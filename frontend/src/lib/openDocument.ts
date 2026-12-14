// Opening and downloading document files by their short-lived links. The link is asked for at the
// moment of the click, never kept: it is a key to a personal document for as long as it lives.

type GetUrl = () => Promise<string>;

/**
 * Opens a file (a PDF) in a new browser tab. The tab is opened synchronously inside the click and only
 * then pointed at the link: iOS Safari blocks a window opened after an `await`.
 */
export async function openInNewTab(getUrl: GetUrl): Promise<void> {
  const tab = window.open("", "_blank");
  try {
    const url = await getUrl();
    if (tab) {
      // The new tab must not be able to reach back into the app.
      tab.opener = null;
      tab.location.href = url;
    } else {
      window.location.assign(url);
    }
  } catch (err) {
    tab?.close();
    throw err;
  }
}

function clickDownload(url: string) {
  // The link answers with "Content-Disposition: attachment", so following it downloads the file under
  // its "<ФИО> — <type>" name instead of leaving the app.
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Downloads one file, or several one after another (browsers drop downloads started all at once). */
export async function downloadFiles(getUrls: GetUrl[]): Promise<void> {
  for (const [index, getUrl] of getUrls.entries()) {
    if (index > 0) await pause(800);
    clickDownload(await getUrl());
  }
}
