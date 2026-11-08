"use client";
import { createElement as e, useRef, useState } from "react";
import type { ReactNode } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
export function safeMarkdownUrl(value: string) {
  const safe = defaultUrlTransform(value);
  return safe && (!/^[a-z][a-z\d+.-]*:/i.test(safe) || /^https?:/i.test(safe)) ? safe : "";
}
function CodeBlock({ children }: { children?: ReactNode }) {
  const pre = useRef<HTMLPreElement>(null), [copied, setCopied] = useState(false), [failed, setFailed] = useState(false);
  return e("div", { className: "markdown-code-block" },
    e("div", { className: "code-block-toolbar" }, e("span", null, "Code"), e("button", { type: "button", onClick: async () => {
      try { await navigator.clipboard.writeText(pre.current?.textContent ?? ""); setCopied(true); setFailed(false); }
      catch { setFailed(true); }
    } }, failed ? "Copy unavailable" : copied ? "Copied" : "Copy code")), e("pre", { ref: pre }, children));
}
export function AssistantMarkdown({ text }: { text: string }) {
  return e("div", { className: "assistant-markdown" }, e(Markdown, { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeSanitize], skipHtml: true, urlTransform: safeMarkdownUrl,
    components: {
      pre: CodeBlock,
      a: ({ href, children }) => href ? e("a", { href, target: "_blank", rel: "noopener noreferrer" }, children) : e("span", null, children),
      img: ({ alt }) => e("span", { className: "markdown-image-note" }, "Image omitted" + (alt ? ": " + alt : "")),
      table: ({ children }) => e("div", { className: "markdown-table-wrap" }, e("table", null, children)),
    }, children: text }));
}
