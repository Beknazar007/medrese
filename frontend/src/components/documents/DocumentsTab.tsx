import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import DownloadIcon from "@mui/icons-material/Download";
import EditIcon from "@mui/icons-material/Edit";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { Alert, Box, Button, Paper, Skeleton, Snackbar, Typography } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { documentsApi } from "../../api/entities";
import type { DocumentItem, DocumentOwnerKind } from "../../api/types";
import { useConfirm } from "../../context/ConfirmContext";
import { apiErrorMessage } from "../../lib/errors";
import { formatDate } from "../../lib/localDate";
import { downloadFiles, openInNewTab } from "../../lib/openDocument";
import LoadErrorAlert from "../LoadErrorAlert";
import { BIG_BUTTON_SX } from "./buttons";
import DocumentStatusChip from "./DocumentStatusChip";
import DocumentUploadDialog from "./DocumentUploadDialog";
import DocumentViewerDialog from "./DocumentViewerDialog";

type Editor = { kind: "create" } | { kind: "edit"; document: DocumentItem } | null;

function isStorageOff(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 503;
}

/** The "Documents" tab of a student's or teacher's card: what is missing, what is on file, and — unless
 *  read-only — adding, editing and deleting. Mounted only when the tab is open, so a card opened without
 *  the tab (a teacher's journal) never asks the server for documents. */
export default function DocumentsTab({
  ownerKind,
  ownerId,
  ownerName,
  readOnly = false,
}: {
  ownerKind: DocumentOwnerKind;
  ownerId: number;
  ownerName: string;
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const queryKey = ["documents", ownerKind, ownerId];
  const { data, isLoading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => documentsApi.listFor(ownerKind, ownerId),
  });
  const [editor, setEditor] = useState<Editor>(null);
  const [viewing, setViewing] = useState<DocumentItem | null>(null);
  const [storageOff, setStorageOff] = useState(false);
  const [snackbar, setSnackbar] = useState<string | null>(null);

  // One block per type, in the order the server sent (type order, newest first within a type).
  const byType = useMemo(() => {
    const blocks: { typeName: string; documents: DocumentItem[] }[] = [];
    for (const document of data?.documents ?? []) {
      const last = blocks[blocks.length - 1];
      if (last && last.typeName === document.type_name) last.documents.push(document);
      else blocks.push({ typeName: document.type_name, documents: [document] });
    }
    return blocks;
  }, [data]);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey });
  }

  function failed(err: unknown, fallback: string) {
    if (isStorageOff(err)) setStorageOff(true);
    setSnackbar(apiErrorMessage(err, fallback, t));
  }

  async function open(document: DocumentItem) {
    const [first] = document.files;
    // A single PDF goes straight to a new tab; pictures and mixed documents open in the viewer.
    if (document.files.length === 1 && first.content_type === "application/pdf") {
      try {
        await openInNewTab(async () => (await documentsApi.fileUrl(document.id, first.id)).url);
      } catch (err) {
        failed(err, t("common.failed_to_load"));
      }
      return;
    }
    setViewing(document);
  }

  async function download(document: DocumentItem) {
    try {
      await downloadFiles(
        document.files.map((f) => async () => (await documentsApi.fileUrl(document.id, f.id, true)).url),
      );
    } catch (err) {
      failed(err, t("common.failed_to_load"));
    }
  }

  async function remove(document: DocumentItem) {
    const ok = await confirm({
      message: t("documents.delete_confirm"),
      destructive: true,
      confirmLabel: t("documents.delete"),
    });
    if (!ok) return;
    try {
      await documentsApi.remove(document.id);
      setSnackbar(t("common.deleted"));
      refresh();
    } catch (err) {
      failed(err, t("common.failed_to_delete"));
    }
  }

  if (isLoading) return <Skeleton variant="rounded" height={160} />;
  if (error || !data) {
    return (
      <LoadErrorAlert
        message={error ? apiErrorMessage(error, t("errors.load_failed"), t) : undefined}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      {storageOff && <Alert severity="warning">{t("documents.storage_off")}</Alert>}

      {!readOnly && (
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setEditor({ kind: "create" })}
          sx={{ ...BIG_BUTTON_SX, alignSelf: { xs: "stretch", sm: "flex-start" } }}
        >
          {t("documents.add")}
        </Button>
      )}

      {data.missing.map((missing) => (
        <Paper
          key={`missing-${missing.type_id}`}
          variant="outlined"
          sx={{ p: 1.5, display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}
          data-testid="document-missing"
        >
          <Typography variant="body1" sx={{ flex: "1 1 200px" }}>
            {missing.name}
          </Typography>
          <DocumentStatusChip mark="missing" />
          {missing.expired && <DocumentStatusChip mark="expired" />}
        </Paper>
      ))}

      {data.documents.length === 0 && <Alert severity="info">{t("documents.empty")}</Alert>}

      {byType.map((block) => (
        <Box key={block.typeName} sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <Typography variant="subtitle1" sx={{ mt: 1 }}>
            {block.typeName}
          </Typography>
          {block.documents.map((document) => (
            <Paper key={document.id} variant="outlined" sx={{ p: 1.5, display: "flex", flexDirection: "column", gap: 1 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                {document.valid_until && (
                  <Typography variant="body2">
                    {t("documents.valid_until")}: {formatDate(document.valid_until)}
                  </Typography>
                )}
                {document.status === "expiring" && <DocumentStatusChip mark="expiring" />}
                {document.status === "expired" && <DocumentStatusChip mark="expired" />}
                <Typography variant="body2" color="text.secondary">
                  {t("documents.pages", { count: document.files.length })}
                </Typography>
              </Box>
              {document.excuse && (
                <Typography variant="body2" color="text.secondary">
                  {formatDate(document.excuse.date_from)} — {formatDate(document.excuse.date_to)}
                </Typography>
              )}
              {document.comment && (
                <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                  {t("documents.comment")}: {document.comment}
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary">
                {document.created_by
                  ? t("documents.uploaded_by", {
                      user: document.created_by,
                      date: formatDate(document.created_at),
                    })
                  : t("documents.uploaded_on", { date: formatDate(document.created_at) })}
              </Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(4, auto)" }, gap: 1, justifyContent: "start" }}>
                <Button variant="outlined" startIcon={<VisibilityIcon />} onClick={() => void open(document)} sx={BIG_BUTTON_SX}>
                  {t("documents.open")}
                </Button>
                <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => void download(document)} sx={BIG_BUTTON_SX}>
                  {t("documents.download")}
                </Button>
                {!readOnly && (
                  <>
                    <Button
                      variant="outlined"
                      startIcon={<EditIcon />}
                      onClick={() => setEditor({ kind: "edit", document })}
                      sx={BIG_BUTTON_SX}
                    >
                      {t("documents.edit")}
                    </Button>
                    <Button
                      variant="outlined"
                      color="error"
                      startIcon={<DeleteIcon />}
                      onClick={() => void remove(document)}
                      sx={BIG_BUTTON_SX}
                    >
                      {t("documents.delete")}
                    </Button>
                  </>
                )}
              </Box>
            </Paper>
          ))}
        </Box>
      ))}

      {editor && (
        <DocumentUploadDialog
          ownerKind={ownerKind}
          ownerId={ownerId}
          mode={editor}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            setSnackbar(t("common.saved"));
            refresh();
          }}
        />
      )}
      {viewing && <DocumentViewerDialog document={viewing} ownerName={ownerName} onClose={() => setViewing(null)} />}
      <Snackbar open={Boolean(snackbar)} autoHideDuration={3000} onClose={() => setSnackbar(null)} message={snackbar} />
    </Box>
  );
}
