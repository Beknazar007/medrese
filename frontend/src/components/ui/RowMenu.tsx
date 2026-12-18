import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { IconButton, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

export interface RowMenuItem {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
}

/** «⋮» of a list row (design kit): rare and dangerous actions live here, never as a red button on
 *  every card. Labelled items, so nothing is a bare icon. */
export default function RowMenu({
  label,
  onEdit,
  onDelete,
  extra = [],
}: {
  label: string;
  onEdit?: () => void;
  onDelete?: () => void;
  extra?: RowMenuItem[];
}) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const items: RowMenuItem[] = [
    ...(onEdit ? [{ label: t("common.edit"), icon: <EditOutlinedIcon />, onClick: onEdit }] : []),
    ...extra,
    ...(onDelete ? [{ label: t("common.remove"), icon: <DeleteOutlineIcon />, onClick: onDelete, danger: true }] : []),
  ];
  if (items.length === 0) return null;
  return (
    <>
      <IconButton
        aria-label={`${t("rd.lesson.more")}: ${label}`}
        aria-haspopup="menu"
        onClick={(e) => {
          e.stopPropagation();
          setAnchor(e.currentTarget);
        }}
        sx={{ border: 1, borderColor: "divider", borderRadius: "12px", width: 44, height: 44, flexShrink: 0 }}
      >
        <MoreVertIcon />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        onClick={(e) => e.stopPropagation()}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {items.map((it) => (
          <MenuItem
            key={it.label}
            onClick={() => {
              setAnchor(null);
              it.onClick();
            }}
            // Finger-sized on the phone: the same 48 px as the other buttons.
            sx={{ minWidth: 200, minHeight: 48, color: it.danger ? "error.main" : undefined }}
          >
            {it.icon && <ListItemIcon sx={{ color: it.danger ? "error.main" : undefined }}>{it.icon}</ListItemIcon>}
            <ListItemText>{it.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
