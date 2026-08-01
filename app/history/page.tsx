import Link from "next/link";
import { requireChatGPTUser, chatGPTSignOutPath } from "@/app/chatgpt-auth";
import HistoryClient from "./history-client";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const user = await requireChatGPTUser("/history");
  return (
    <main className="history-shell">
      <header className="history-header">
        <Link className="brand-lockup history-brand" href="/">
          <span className="brand-mark" aria-hidden="true">Q</span>
          <span><strong>Qwixx Strength Lab</strong><small>Game history</small></span>
        </Link>
        <nav aria-label="History actions">
          <span className="history-account">{user.displayName}</span>
          <Link className="quiet-button history-link-button" href="/">Play</Link>
          <a className="quiet-button history-link-button" href={chatGPTSignOutPath("/")}>Sign out</a>
        </nav>
      </header>
      <HistoryClient />
    </main>
  );
}
