import PhotoCameraIcon from "@mui/icons-material/PhotoCamera";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  MenuItem,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { documentTypesApi, documentsApi } from "../../api/entities";
import type { DocumentItem, DocumentOwnerKind } from "../../api/types";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useSingleFlight } from "../../hooks/useSingleFlight";
import { MAX_PAGES, prepareFile, type PreparedPage } from "../../lib/documentFiles";
import { apiErrorMessage } from "../../lib/errors";
import { yearsAheadIso } from "../../lib/localDate";
import { BIG_BUTTON_SX } from "./buttons";
import { uploadedLine } from "./documentText";

// The same range the server enforces (services/documents.py: check_valid_until).
const VALID_UNTIL_MIN = "1990-01-01";
const VALID_UNTIL_MAX_YEARS_AHEAD = 50;

const COMMENT_MAX = 500;

interface Page extends PreparedPage {
  key: number;
  previewUrl: string | null;
}

type Mode = { kind: "create" } | { kind: "edit"; document: DocumentItem };

export default function DocumentUploadDialog({
  ownerKind,
  ownerId,
  mode,
  onClose,
  onSaved,
}: {
  ownerKind: DocumentOwnerKind;
  ownerId: number;
  mode: Mode;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const runOnce = useSingleFlight();
  const editing = mode.kind === "edit" ? mode.document : null;

  const { data: types } = useQuery({
    queryKey: ["document-types", ownerKind, "with-archived"],
    // With archived ones: a document of a since-archived type still shows its type while being edited.
    queryFn: () => documentTypesApi.list(ownerKind, true),
  });
  // Archived and system types are never offered for a new choice; an excuse certificate keeps its own type.
  const choosable = (types ?? []).filter(
    (type) => !type.is_system && (!type.is_archived || type.id === editing?.document_type_id),
  );

  const [typeId, setTypeId] = useState<number | "">(editing?.document_type_id ?? "");
  const [validUntil, setValidUntil] = useState(editing?.valid_until ?? "");
  const validUntilMax = yearsAheadIso(VALID_UNTIL_MAX_YEARS_AHEAD);
  const [comment, setComment] = useState(editing?.comment ?? "");
  const [pages, setPages] = useState<Page[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pageError, setPageError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [networkFailed, setNetworkFailed] = useState(false);
  const nextKey = useRef(1);
  const abortRef = useRef<AbortController | null>(null);
  // The latest pages for code outside render: the cleanup below and adding several files in a row.
  const pagesRef = useRef<Page[]>([]);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  // Previews hold decoded pictures in memory until released; an unfinished upload is cancelled.
  useEffect(
    () => () => {
      for (const page of pagesRef.current) if (page.previewUrl) URL.revokeObjectURL(page.previewUrl);
      abortRef.current?.abort();
    },
    [],
  );

  const selectedType = editing?.is_system
    ? undefined
    : (types ?? []).find((type) => type.id === typeId);
  const needsDate = Boolean(selectedType?.has_expiry);
  const uploading = progress !== null;

  async function addFiles(files: FileList | null, fromCamera: boolean) {
    if (!files || files.length === 0) return;
    setPageError(null);
    setPreparing(true);
    try {
      let count = pagesRef.current.length;
      for (const file of Array.from(files)) {
        if (count >= MAX_PAGES) {
          setPageError(t("documents.max_pages"));
          break;
        }
        const prepared = await prepareFile(file, fromCamera);
        if (typeof prepared === "string") {
          setPageError(t(`documents.${prepared}`));
          continue;
        }
        const page: Page = {
          ...prepared,
          key: nextKey.current++,
          previewUrl: prepared.kind === "application/pdf" ? null : URL.createObjectURL(prepared.blob),
        };
        count += 1;
        setPages((current) => [...current, page]);
      }
    } catch {
      setPageError(t("documents.format"));
    } finally {
      setPreparing(false);
    }
  }

  function removePage(key: number) {
    setPages((current) => {
      const page = current.find((p) => p.key === key);
      if (page?.previewUrl) URL.revokeObjectURL(page.previewUrl);
      return current.filter((p) => p.key !== key);
    });
    setPageError(null);
  }

  function validate(): boolean {
    const errors: Record<string, string> = {};
    if (!editing?.is_system && typeId === "") errors.type = t("validation.required");
    if (needsDate && !validUntil) errors.valid_until = t("validation.required");
    // ISO dates compare as strings; a typed year like 2207 would hide the document from "expiring".
    else if (validUntil && (validUntil < VALID_UNTIL_MIN || validUntil > validUntilMax))
      errors.valid_until = t("errors.documents_valid_until_range");
    if (!editing && pages.length === 0) errors.pages = t("documents.pages_required");
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function save() {
    // Checked here first: nothing is sent while a field is wrong (criterion 18).
    if (!validate()) return;
    setFormError(null);
    setNetworkFailed(false);
    if (editing) {
      try {
        await documentsApi.update(editing.id, {
          ...(editing.is_system ? {} : { document_type_id: Number(typeId) }),
          valid_until: validUntil || null,
          comment: comment.trim() || null,
        });
        onSaved();
      } catch (err) {
        setFormError(apiErrorMessage(err, t("common.failed_to_save"), t));
      }
      return;
    }
    const form = new FormData();
    form.append("document_type_id", String(typeId));
    if (validUntil) form.append("valid_until", validUntil);
    if (comment.trim()) form.append("comment", comment.trim());
    for (const page of pages) form.append("files", page.blob, page.name);
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);
    try {
      await documentsApi.upload(ownerKind, ownerId, form, setProgress, controller.signal);
      onSaved();
    } catch (err) {
      if (controller.signal.aborted) return;
      // No answer at all = the connection dropped: the form stays as it is, one tap to try again.
      if (axios.isAxiosError(err) && !err.response) setNetworkFailed(true);
      else setFormError(apiErrorMessage(err, t("common.failed_to_save"), t));
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  }

  const submit = () => runOnce(save);

  return (
    <Dialog open onClose={uploading ? undefined : onClose} maxWidth="sm" fullWidth fullScreen={isMobile}>
      <DialogTitle>{editing ? t("documents.edit_title") : t("documents.add")}</DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "8px !important" }}>
        {editing && (
          <Typography variant="body2" color="text.secondary">
            {uploadedLine(editing, t)}
          </Typography>
        )}
        {editing?.is_system ? (
          <TextField label={t("documents.type")} value={editing.type_name} disabled fullWidth />
        ) : (
          <TextField
            select
            required
            label={t("documents.type")}
            value={typeId}
            onChange={(e) => {
              setTypeId(e.target.value === "" ? "" : Number(e.target.value));
              setFieldErrors(({ type: _omit, ...rest }) => rest);
            }}
            error={Boolean(fieldErrors.type)}
            helperText={fieldErrors.type}
            disabled={uploading}
            fullWidth
          >
            {choosable.map((type) => (
              <MenuItem key={type.id} value={type.id}>
                {type.name}
              </MenuItem>
            ))}
          </TextField>
        )}

        <TextField
          type="date"
          label={t("documents.valid_until")}
          required={needsDate}
          value={validUntil}
          onChange={(e) => {
            setValidUntil(e.target.value);
            setFieldErrors(({ valid_until: _omit, ...rest }) => rest);
          }}
          error={Boolean(fieldErrors.valid_until)}
          helperText={fieldErrors.valid_until}
          disabled={uploading}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: VALID_UNTIL_MIN, max: validUntilMax } }}
          fullWidth
        />

        <TextField
          label={t("documents.comment")}
          value={comment}
          onChange={(e) => setComment(e.target.value.slice(0, COMMENT_MAX))}
          helperText={`${comment.length} / ${COMMENT_MAX}`}
          disabled={uploading}
          multiline
          minRows={2}
          fullWidth
        />

        {!editing && (
          <>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              <Button
                component="label"
                variant="outlined"
                startIcon={<PhotoCameraIcon />}
                disabled={uploading || preparing || pages.length >= MAX_PAGES}
                sx={{ ...BIG_BUTTON_SX, flex: "1 1 160px" }}
              >
                {t("documents.take_photo")}
                {/* capture="environment": the phone's back camera opens straight away. */}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    const files = e.target.files;
                    void addFiles(files, true).finally(() => (e.target.value = ""));
                  }}
                />
              </Button>
              <Button
                component="label"
                variant="outlined"
                startIcon={<UploadFileIcon />}
                disabled={uploading || preparing || pages.length >= MAX_PAGES}
                sx={{ ...BIG_BUTTON_SX, flex: "1 1 160px" }}
              >
                {t("documents.choose_file")}
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  multiple
                  hidden
                  onChange={(e) => {
                    const files = e.target.files;
                    void addFiles(files, false).finally(() => (e.target.value = ""));
                  }}
                />
              </Button>
            </Box>
            {preparing && <LinearProgress />}
            {pages.length >= MAX_PAGES && !pageError && (
              <Typography variant="body2" color="text.secondary">
                {t("documents.max_pages")}
              </Typography>
            )}
            {pageError && <Alert severity="warning">{pageError}</Alert>}
            {fieldErrors.pages && <Alert severity="error">{fieldErrors.pages}</Alert>}

            {pages.length > 0 && (
              <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 1 }}>
                {pages.map((page, index) => (
                  <Paper key={page.key} variant="outlined" sx={{ p: 1, display: "flex", flexDirection: "column", gap: 1 }}>
                    <Box
                      sx={{
                        height: 110,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        bgcolor: "action.hover",
                        borderRadius: 1,
                        overflow: "hidden",
                      }}
                    >
                      {page.previewUrl ? (
                        <Box
                          component="img"
                          src={page.previewUrl}
                          alt={t("documents.page_n", { n: index + 1 })}
                          sx={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                        />
                      ) : (
                        <PictureAsPdfIcon sx={{ fontSize: 48, color: "text.secondary" }} />
                      )}
                    </Box>
                    <Typography variant="caption" noWrap title={page.name}>
                      {t("documents.page_n", { n: index + 1 })} · {page.name}
                    </Typography>
                    <Button
                      variant="outlined"
                      color="error"
                      disabled={uploading}
                      onClick={() => removePage(page.key)}
                      sx={{ minHeight: 48 }}
                    >
                      {t("documents.remove_page")}
                    </Button>
                  </Paper>
                ))}
              </Box>
            )}
          </>
        )}

        {uploading && (
          <Box>
            <Typography variant="body2" sx={{ mb: 0.5 }}>
              {t("documents.uploading")} {progress}%
            </Typography>
            <LinearProgress variant="determinate" value={progress ?? 0} />
          </Box>
        )}
        {networkFailed && (
          <Alert
            severity="error"
            action={
              <Button color="inherit" onClick={submit} sx={{ minHeight: 48 }}>
                {t("documents.retry")}
              </Button>
            }
          >
            {t("documents.upload_failed")}
          </Alert>
        )}
        {formError && <Alert severity="error">{formError}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={uploading} sx={{ minHeight: 48 }}>
          {t("common.cancel")}
        </Button>
        <Button variant="contained" onClick={submit} disabled={uploading || preparing} sx={{ minHeight: 48 }}>
          {t("common.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
