import { useEffect, useRef, useState } from "react";
import { attachmentDownloadUrl, resolveTaskboardUrl } from "../api";
import { useTaskboardI18n } from "../i18n";
import type { Attachment } from "../types";

export function isHtmlAttachment(attachment: Attachment): boolean {
  return attachment.contentType.split(";")[0].toLowerCase() === "text/html"
    || /\.html?$/i.test(attachment.filename);
}

// A blob URL keeps the Taskboard page URL out of the artifact's document.
const PREVIEW_HEAD = `<!doctype html><meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'">
`;

export function HtmlAttachmentPreview({ attachment, onClose }: {
  attachment: Attachment;
  onClose: () => void;
}) {
  const { text } = useTaskboardI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
    const controller = new AbortController();
    let previewUrl: string | undefined;
    void fetch(resolveTaskboardUrl(attachmentDownloadUrl(attachment)), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.text();
      })
      .then((html) => {
        if (controller.signal.aborted) return;
        previewUrl = URL.createObjectURL(new Blob([PREVIEW_HEAD, html], { type: "text/html;charset=utf-8" }));
        setUrl(previewUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [attachment]);

  return (
    <dialog ref={dialogRef} className="artifact-preview" aria-labelledby="artifact-preview-title" onClose={onClose}>
      <header>
        <h2 id="artifact-preview-title">{attachment.filename}</h2>
        <button className="button secondary" type="button" onClick={() => dialogRef.current?.close()}>
          {text("关闭预览", "Close preview")}
        </button>
      </header>
      {url ? (
        <iframe src={url} title={attachment.filename} sandbox="allow-scripts" referrerPolicy="no-referrer" />
      ) : failed ? (
        <p role="alert">{text("无法加载交互产物，请关闭后重试。", "Could not load the artifact. Close the preview and try again.")}</p>
      ) : (
        <p role="status">{text("正在加载预览…", "Loading preview…")}</p>
      )}
    </dialog>
  );
}
