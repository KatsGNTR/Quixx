import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

const repositoryRoot = process.cwd();
const trackedMarkdown = execFileSync(
  "git",
  ["ls-files", "-z", "--", "*.md"],
  { cwd: repositoryRoot, encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean);

const allowedRootMarkdown = new Set(["README.md", "AGENTS.md"]);
const failures = [];

function withoutFencedCode(markdown) {
  let fenced = false;
  return markdown
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return "";
      }
      return fenced ? "" : line;
    })
    .join("\n");
}

function linkDestination(raw) {
  const value = raw.trim();
  if (value.startsWith("<")) {
    const closing = value.indexOf(">");
    return closing >= 0 ? value.slice(1, closing) : value.slice(1);
  }
  return value.split(/\s+/, 1)[0];
}

function isExternal(destination) {
  return (
    destination.startsWith("#") ||
    /^[a-z][a-z\d+.-]*:/i.test(destination) ||
    destination.startsWith("//")
  );
}

for (const markdownPath of trackedMarkdown) {
  const normalizedPath = markdownPath.replaceAll("\\", "/");
  if (
    !allowedRootMarkdown.has(normalizedPath) &&
    !normalizedPath.startsWith("docs/")
  ) {
    failures.push(
      `${normalizedPath}: Markdown must live in docs/ unless it is README.md or AGENTS.md`,
    );
  }

  const markdown = withoutFencedCode(
    readFileSync(resolve(repositoryRoot, markdownPath), "utf8"),
  ).replace(/`[^`\n]*`/g, "");
  const destinations = [];

  for (const match of markdown.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    destinations.push(linkDestination(match[1]));
  }
  for (const match of markdown.matchAll(/^\s{0,3}\[[^\]]+\]:\s*(.+)$/gm)) {
    destinations.push(linkDestination(match[1]));
  }

  for (const destination of destinations) {
    if (!destination || isExternal(destination)) continue;

    let decoded;
    try {
      decoded = decodeURIComponent(destination.split(/[?#]/, 1)[0]);
    } catch {
      failures.push(`${normalizedPath}: invalid URL encoding in ${destination}`);
      continue;
    }

    const target = resolve(repositoryRoot, dirname(markdownPath), decoded);
    if (!existsSync(target)) {
      failures.push(`${normalizedPath}: missing local link target ${destination}`);
      continue;
    }
    if (destination.endsWith("/") && !statSync(target).isDirectory()) {
      failures.push(`${normalizedPath}: expected directory target ${destination}`);
    }
  }
}

if (failures.length > 0) {
  console.error(`Markdown validation failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Validated ${trackedMarkdown.length} tracked Markdown files.`);
}
