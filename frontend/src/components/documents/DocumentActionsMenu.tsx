import DeleteIcon from "@mui/icons-material/Delete";
import DownloadIcon from "@mui/icons-material/Download";
import EditIcon from "@mui/icons-material/Edit";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { Drawer, ListItemIcon, ListItemText, Menu, MenuItem, MenuList, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { DocumentItem } from "../../api/types";
import { useIsMobile } from "../../hooks/useIsMobile";

export type DocumentAction = "open" | "download" | "edit" | "delete";

// Criterion 50: every item is labelled and at least 48 px high, on a phone and on a computer alike.
// MUI sets MenuItem's height to "auto" from "sm" up in a media query that outranks a plain sx value,
// hence the doubled class.
const ITEM_SX = { "&.MuiMenuItem-root": { minHeight: 48 } } as const;

/** The «⋮» actions of one document: a bottom sheet on a phone (in reach of the thumb), a menu next to
 *  the button on a computer. The action runs inside the tap itself — opening a PDF calls window.open,
 *  which iOS Safari only allows synchronously in a user gesture. */
export default function DocumentActionsMenu({
  document,
  anchorEl,
  readOnly,
  onClose,
  onAction,
}: {
  document: DocumentItem | null;
  anchorEl: HTMLElement | null;
  readOnly: boolean;
  onClose: () => void;
  onAction: (action: DocumentAction, document: DocumentItem) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const open = Boolean(document);

  const items: { action: DocumentAction; label: string; icon: ReactNode; danger?: boolean }[] = [
    { action: "open", label: t("documents.open"), icon: <VisibilityIcon /> },
    { action: "download", label: t("documents.download"), icon: <DownloadIcon /> },
    ...(readOnly
      ? []
      : [
          { action: "edit" as const, label: t("documents.edit"), icon: <EditIcon /> },
          { action: "delete" as const, label: t("documents.delete"), icon: <DeleteIcon />, danger: true },
        ]),
  ];

  const list = items.map((item) => (
    <MenuItem
      key={item.action}
      onClick={() => {
        const current = document;
        onClose();
        if (current) onAction(item.action, current);
      }}
      sx={{ ...ITEM_SX, ...(item.danger ? { color: "error.main" } : {}) }}
    >
      <ListItemIcon sx={item.danger ? { color: "error.main" } : undefined}>{item.icon}</ListItemIcon>
      <ListItemText>{item.label}</ListItemText>
    </MenuItem>
  ));

  if (isMobile) {
    return (
      <Drawer
        anchor="bottom"
        open={open}
        onClose={onClose}
        // A drawer sits below dialogs by default (zIndex.drawer < zIndex.modal); this one opens from the
        // card dialog, so it has to come above it.
        sx={{ zIndex: (theme) => theme.zIndex.modal + 1 }}
        slotProps={{
          paper: {
            sx: { borderTopLeftRadius: 16, borderTopRightRadius: 16, pb: "env(safe-area-inset-bottom)" },
            "aria-label": t("common.actions"),
          },
        }}
      >
        {document && (
          <Typography variant="subtitle2" color="text.secondary" sx={{ px: 2, pt: 2, pb: 0.5 }} noWrap>
            {document.type_name}
          </Typography>
        )}
        <MenuList autoFocusItem={open} sx={{ pb: 1 }}>
          {list}
        </MenuList>
      </Drawer>
    );
  }

  return (
    <Menu
      anchorEl={anchorEl}
      open={open && Boolean(anchorEl)}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      transformOrigin={{ vertical: "top", horizontal: "right" }}
    >
      {list}
    </Menu>
  );
}
