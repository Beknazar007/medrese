import type { TFunction } from "i18next";
import type { DocumentItem } from "../../api/types";
import { formatDate } from "../../lib/localDate";

/** «Жүктөгөн: rector, 15.12.2026» — shown where the whole document is looked at: the viewer and the
 *  edit form (criterion 17a keeps the list row to the upload date only). */
export function uploadedLine(document: DocumentItem, t: TFunction): string {
  const date = formatDate(document.created_at);
  return document.created_by
    ? t("documents.uploaded_by", { user: document.created_by, date })
    : t("documents.uploaded_on", { date });
}

// The catch-all type. Its name says nothing about the paper, so a row of this type is titled by its
// comment instead (criterion 17a). Types carry no code for it (only system types do), and the seeded
// Kyrgyz name is what the server stores whatever the interface language is.
const OTHER_TYPE_NAME = "Башка";

/** The row title: the type, or the comment for a document of the catch-all type that has one. */
export function documentTitle(document: DocumentItem): string {
  return document.type_name === OTHER_TYPE_NAME && document.comment ? document.comment : document.type_name;
}
