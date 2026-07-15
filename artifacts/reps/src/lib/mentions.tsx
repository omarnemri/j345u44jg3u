import React from "react";

const MENTION_PATTERN = /(@[a-zA-Z0-9_]{2,32})/g;

/** Renders message text with `@username` mentions highlighted in the primary color. */
export function renderWithMentions(content: string, currentUsername?: string): React.ReactNode {
  const parts = content.split(MENTION_PATTERN);
  return parts.map((part, i) => {
    if (part.startsWith("@")) {
      const isMe = currentUsername && part.slice(1).toLowerCase() === currentUsername.toLowerCase();
      return (
        <span
          key={i}
          className={isMe ? "text-primary font-bold bg-primary/10 px-0.5" : "text-primary font-bold"}
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}
