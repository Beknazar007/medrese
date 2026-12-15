import AddIcon from "@mui/icons-material/Add";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import {
  Alert,
  Box,
  Button,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  Paper,
  Skeleton,
  Snackbar,
  Typography,
} from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { documentsApi } from "../../api/entities";
import type { DocumentItem, DocumentOwnerKind } from "../../api/types";
import { useConfirm } from "../../context/ConfirmContext";
import { apiErrorMessage } from "../../lib/errors";
import { formatDate } from "../../lib/localDate";
import { downloadFiles, openInNewTab } from "../../lib/openDocument";
import LoadErrorAlert from "../LoadErrorAlert";
import { BIG_BUTTON_SX } from "./buttons";
import DocumentActionsMenu from "./DocumentActionsMenu";
import DocumentStatusChip from "./DocumentStatusChip";
import DocumentUploadDialog from "./DocumentUploadDialog";
import DocumentViewerDialog from "./DocumentViewerDialog";
import { documentTitle } from "./documentText";

/** One document as a single compact row (criterion 17a): the title, one line of facts, the comment cut to
 *  one line, the status mark on the right. A tap opens the document; the rest is behind «⋮». */
function DocumentRow({
  document,
  divider,
  onOpen,
  onMore,
}: {
  document: DocumentItem;
  divider: boolean;
  onOpen: () => void;
  onMore: (anchor: HTMLElement) => void;
}) {
  const { t } = useTranslation();
  const title = documentTitle(document);
  // The catch-all type is already titled by its comment — no need to repeat it underneath.
  const commentLine = document.comment && title !== document.comment ? document.comment : null;
  const facts = [
    document.valid_until && `${t("documents.valid_until")}: ${formatDate(document.valid_until)}`,
    t("documents.pages", { count: document.files.length }),
    t("documents.uploaded_on", { date: formatDate(document.created_at) }),
  ].filter((fact): fact is string => Boolean(fact));
  return (
    <ListItem
      disablePadding
      divider={divider}
      data-testid="document-row"
      secondaryAction={
        <IconButton
          edge="end"
          aria-label={t("common.actions")}
          aria-haspopup="true"
          onClick={(e) => onMore(e.currentTarget)}
          sx={{ width: 48, height: 48 }}
        >
          <MoreVertIcon />
        </IconButton>
      }
      sx={{ "& .MuiListItemSecondaryAction-root": { right: 12 } }}
    >
      <ListItemButton onClick={onOpen} sx={{ py: 0.75, pl: 1.5, pr: "56px !important", display: "block" }}>
        {/* The mark shares the title's line, so the facts below get the full width of a phone. */}
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
          <Typography
            variant="body2"
            sx={{
              flex: 1,
              minWidth: 0,
              fontWeight: 500,
              display: "-webkit-box",
              // A long type name may take two lines; a comment standing in as the title only one.
              WebkitLineClamp: title === document.comment ? 1 : 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {title}
          </Typography>
          {document.status === "expiring" && <DocumentStatusChip mark="expiring" />}
          {document.status === "expired" && <DocumentStatusChip mark="expired" />}
        </Box>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.4 }}>
          {facts.map((fact, i) => (
            <span key={i}>
              {i > 0 && " · "}
              {/* Wrap between facts, never inside one: a date is not split across lines. */}
              <span style={{ whiteSpace: "nowrap" }}>{fact}</span>
            </span>
          ))}
        </Typography>
        {document.excuse && (
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            {formatDate(document.excuse.date_from)} — {formatDate(document.excuse.date_to)}
          </Typography>
        )}
        {commentLine && (
          <Typography variant="caption" component="div" noWrap title={commentLine}>
            {commentLine}
          </Typography>
        )}
      </ListItemButton>
    </ListItem>
  );
}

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
  const [actions, setActions] = useState<{ document: DocumentItem; anchor: HTMLElement } | null>(null);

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

      {data.missing.length > 0 && (
        <Paper variant="outlined">
          <List disablePadding>
            {data.missing.map((missing, i) => (
              <ListItem
                key={`missing-${missing.type_id}`}
                divider={i < data.missing.length - 1}
                sx={{ py: 0.75, px: 1.5, gap: 1, flexWrap: "wrap" }}
                data-testid="document-missing"
              >
                <Typography variant="body2" sx={{ flex: "1 1 160px", minWidth: 0 }}>
                  {missing.name}
                </Typography>
                <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
                  <DocumentStatusChip mark="missing" />
                  {missing.expired && <DocumentStatusChip mark="expired" />}
                </Box>
              </ListItem>
            ))}
          </List>
        </Paper>
      )}

      {data.documents.length === 0 && <Alert severity="info">{t("documents.empty")}</Alert>}

      {data.documents.length > 0 && (
        // One row per document; the server sends them in type order, so documents of one type stay together.
        <Paper variant="outlined">
          <List disablePadding>
            {data.documents.map((document, i) => (
              <DocumentRow
                key={document.id}
                document={document}
                divider={i < data.documents.length - 1}
                onOpen={() => void open(document)}
                onMore={(anchor) => setActions({ document, anchor })}
              />
            ))}
          </List>
        </Paper>
      )}

      <DocumentActionsMenu
        document={actions?.document ?? null}
        anchorEl={actions?.anchor ?? null}
        readOnly={readOnly}
        onClose={() => setActions(null)}
        onAction={(action, document) => {
          if (action === "open") void open(document);
          else if (action === "download") void download(document);
          else if (action === "edit") setEditor({ kind: "edit", document });
          else void remove(document);
        }}
      />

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
