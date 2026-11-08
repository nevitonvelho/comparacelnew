import { createElement, type ReactNode } from "react";
import { load } from "cheerio";
import type { AnyNode } from "domhandler";
import { safeBlogUrl, type BlogContentBlock, type BlogListItem } from "@/lib/blog-model";

// Search citations may arrive as Markdown even when the article uses plain text.
// Interpret links only; labels and all other text remain escaped React strings.
function references(value: string): ReactNode {
  const pattern = /\[([^\]\r\n]+)\]\((https:\/\/(?:[^\s<>()[\]]|\([^\s<>()[\]]*\))+)\)/g;
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of value.matchAll(pattern)) {
    if (!safeBlogUrl(match[2])) continue;
    parts.push(value.slice(cursor, match.index));
    parts.push(<a key={match.index} href={match[2]} rel="noopener noreferrer nofollow">{match[1]}</a>);
    cursor = match.index! + match[0].length;
  }
  if (!parts.length) return value;
  parts.push(value.slice(cursor));
  return parts;
}

// Render only supported inline elements. Stored HTML never reaches the DOM directly.
function inline(value: string): ReactNode {
  const root = load(value, {}, false).root();
  function render(node: AnyNode, key: number, inLink = false): ReactNode {
    if (node.type === "text") return inLink ? node.data : references(node.data);
    if (node.type !== "tag") return null;
    // Existing editor links must not receive nested citation anchors.
    const children = node.children.map((child, index) => render(child, index, inLink || node.name === "a"));
    if (["b", "strong", "i", "em"].includes(node.name)) return createElement(node.name, { key }, children);
    if (node.name === "br") return <br key={key} />;
    if (node.name === "a") {
      const href = node.attribs.href || "";
      if (safeBlogUrl(href) || /^\/(?!\/)/.test(href) && !/[\\\s]/.test(href)) return <a key={key} href={href} rel="noopener noreferrer nofollow">{children}</a>;
    }
    return <span key={key}>{children}</span>;
  }
  return root.contents().toArray().map((node, index) => render(node, index));
}
function List({ items, ordered }: { items: BlogListItem[]; ordered: boolean }) {
  const tag = ordered ? "ol" : "ul";
  return createElement(tag, null, items.map((item, i) => <li key={i}>{inline(item.content)}{!!item.items.length && <List items={item.items} ordered={ordered} />}</li>));
}
export function BlogContent({ text, blocks }: { text: string; blocks?: BlogContentBlock[] }) {
  if (!blocks?.length) return <>{text.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{references(p)}</p>)}</>;
  return <>{blocks.map((block, i) => {
    if (block.type === "paragraph") return <p key={i}>{inline(block.data.text)}</p>;
    if (block.type === "header") return createElement(block.data.level === 4 ? "h4" : "h3", { key: i }, inline(block.data.text));
    if (block.type === "quote") return <blockquote key={i}><p>{inline(block.data.text)}</p>{block.data.caption && <cite>{inline(block.data.caption)}</cite>}</blockquote>;
    if (block.type === "list") return <List key={i} items={block.data.items} ordered={block.data.style === "ordered"} />;
    return null;
  })}</>;
}
