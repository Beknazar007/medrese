import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DownloadIcon from "@mui/icons-material/Download";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { documentsApi } from "../../api/entities";
import type { DocumentItem } from "../../api/types";
import { useIsMobile } from "../../hooks/useIsMobile";
import { apiErrorMessage } from "../../lib/errors";
import { downloadFiles, openInNewTab } from "../../lib/openDocument";
import { BIG_BUTTON_SX } from "./buttons";
import { uploadedLine } from "./documentText";

/** One picture page. Its link is asked for when the page is shown, and once more if the picture failed
 *  to load — a two-minute link may have run out while the viewer stood open. Keyed by file id, so
 *  turning the page starts afresh. */
function ImagePage({ documentId, fileId, alt }: { documentId: number; fileId: number; alt: string }) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    documentsApi
      .fileUrl(documentId, fileId)
      .then((link) => !cancelled && setUrl(link.url))
      .catch((err) => !cancelled && setError(apiErrorMessage(err, t("common.failed_to_load"), t)));
    return () => {
      cancelled = true;
    };
  }, [documentId, fileId, attempt, t]);

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!url) return <CircularProgress />;
  return (
    <Box
      component="img"
      src={url}
      alt={alt}
      onError={() => {
        if (attempt > 0) {
          setError(t("common.failed_to_load"));
          return;
        }
        setUrl(null);
        setAttempt(1);
      }}
      sx={{ maxWidth: "100%", maxHeight: isMobile ? "65vh" : "70vh", objectFit: "contain" }}
    />
  );
}

/** Pages of one document inside the app, one at a time with arrows; a PDF page opens in a new tab. */
export default function DocumentViewerDialog({
  document,
  ownerName,
  onClose,
}: {
  document: DocumentItem;
  ownerName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const file = document.files[index];
  const isPdf = file.content_type === "application/pdf";
  const total = document.files.length;

  const getUrl = async (download: boolean) => (await documentsApi.fileUrl(document.id, file.id, download)).url;

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(apiErrorMessage(err, t("common.failed_to_load"), t));
    }
  }

  function turn(to: number) {
    setError(null);
    setIndex(to);
  }

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth fullScreen={isMobile}>
      <DialogTitle>
        {ownerName} — {document.type_name}
      </DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "stretch" }}>
        {/* The list row keeps to one line, so the comment in full and who uploaded it are read here (17a). */}
        <Box>
          {document.comment && (
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
              {t("documents.comment")}: {document.comment}
            </Typography>
          )}
          <Typography variant="caption" color="text.secondary">
            {uploadedLine(document, t)}
          </Typography>
        </Box>
        {total > 1 && (
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
            {t("documents.page_of", { n: index + 1, total })}
          </Typography>
        )}
        <Box
          sx={{
            minHeight: 240,
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            bgcolor: "action.hover",
            borderRadius: 1,
            overflow: "hidden",
          }}
        >
          {isPdf ? (
            <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, p: 2 }}>
              <PictureAsPdfIcon sx={{ fontSize: 64, color: "text.secondary" }} />
              <Button
                variant="contained"
                startIcon={<OpenInNewIcon />}
                sx={BIG_BUTTON_SX}
                onClick={() => run(() => openInNewTab(() => getUrl(false)))}
              >
                {t("documents.open")}
              </Button>
            </Box>
          ) : (
            <ImagePage key={file.id} documentId={document.id} fileId={file.id} alt={t("documents.page_n", { n: index + 1 })} />
          )}
        </Box>
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
        {total > 1 && (
          <>
            <Button startIcon={<ChevronLeftIcon />} disabled={index === 0} onClick={() => turn(index - 1)} sx={BIG_BUTTON_SX}>
              {t("documents.previous")}
            </Button>
            <Button
              endIcon={<ChevronRightIcon />}
              disabled={index === total - 1}
              onClick={() => turn(index + 1)}
              sx={BIG_BUTTON_SX}
            >
              {t("documents.next")}
            </Button>
          </>
        )}
        <Button
          variant="outlined"
          startIcon={<DownloadIcon />}
          onClick={() => run(() => downloadFiles([() => getUrl(true)]))}
          sx={BIG_BUTTON_SX}
        >
          {t("documents.download")}
        </Button>
        <Button onClick={onClose} sx={BIG_BUTTON_SX}>
          {t("common.close")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
