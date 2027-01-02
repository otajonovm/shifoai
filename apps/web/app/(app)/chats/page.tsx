"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AlertTriangle, Bot, Camera, Search, Send, Sparkles } from "lucide-react";
import type {
  ConversationDetail,
  ConversationListFilter,
  ConversationListItem,
} from "@shifoai/schemas";
import { CONVERSATION_STATUS_LABEL } from "@shifoai/schemas";
import { Badge, Button, Card, Input } from "@shifoai/ui";
import { AppShell } from "../../../components/app-shell";
import { ChatsSkeleton } from "../../../components/skeletons";
import { useToast } from "../../../components/use-toast";
import { useAuth } from "../../../lib/auth-context";

const FILTERS: Array<{ id: ConversationListFilter; label: string }> = [
  { id: "ALL", label: "Barchasi" },
  { id: "HANDED_OFF", label: "Sizni kutmoqda" },
  { id: "AI_ACTIVE", label: "AI faol" },
  { id: "RESOLVED", label: "Yopilgan" },
];

function channelLabel(channel: ConversationListItem["channel"]): string {
  if (channel === "telegram_business") return "Telegram Business";
  if (channel === "instagram") return "Instagram";
  if (channel === "whatsapp") return "WhatsApp";
  return "Demo";
}

function senderLabel(sender: string): string {
  if (sender === "patient") return "Bemor";
  if (sender === "ai") return "ShifoAI";
  if (sender === "doctor") return "Shifokor";
  return "Tizim";
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function initialConversationId(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("c");
}

export default function ChatsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [filter, setFilter] = useState<ConversationListFilter>("ALL");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ConversationListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [reply, setReply] = useState("");
  const [mobileThread, setMobileThread] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testText, setTestText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listLoaded, setListLoaded] = useState(false);

  useEffect(() => {
    const fromQuery = initialConversationId();
    if (fromQuery) {
      setSelectedId(fromQuery);
      setMobileThread(true);
      setFilter("HANDED_OFF");
    }
  }, []);

  const reloadList = useCallback(async (): Promise<void> => {
    const result = await api.listConversations({ status: filter, q: query.trim() });
    setItems(result.items);
  }, [api, filter, query]);

  const openConversation = useCallback(
    async (id: string): Promise<void> => {
      setSelectedId(id);
      setMobileThread(true);
      const data = await api.getConversation(id);
      setDetail(data);
      await reloadList();
    },
    [api, reloadList],
  );

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const result = await api.listConversations({ status: filter, q: query.trim() });
        if (cancelled) return;
        setItems(result.items);
        if (!selectedId && result.items[0]) {
          setSelectedId(result.items[0].id);
        }
        setListLoaded(true);
      } catch {
        if (!cancelled) {
          show("danger", "Chatlarni yuklab bo'lmadi.");
          setListLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, filter, query, selectedId, show]);

  useEffect(() => {
    if (!selectedId || authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = await api.getConversation(selectedId);
        if (!cancelled) setDetail(data);
      } catch {
        if (!cancelled) show("danger", "Suhbatni ochib bo'lmadi.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, authLoading, accessToken, api, show]);

  async function onReply(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!selectedId || !reply.trim()) return;
    setBusy(true);
    try {
      await api.replyToConversation(selectedId, { body: reply.trim() });
      setReply("");
      await openConversation(selectedId);
      show("success", "Javob yuborildi.");
    } catch {
      show("danger", "Javob yuborilmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function onHandoff(mode: "HANDED_OFF" | "AI_ACTIVE"): Promise<void> {
    if (!selectedId) return;
    setBusy(true);
    try {
      await api.toggleConversationHandoff(selectedId, {
        mode,
        reason: mode === "HANDED_OFF" ? "Shifokor o'zi oldi" : undefined,
      });
      await openConversation(selectedId);
      show("success", mode === "AI_ACTIVE" ? "AI ga qaytarildi." : "Siz oldingiz.");
    } catch {
      show("danger", "Holatni o'zgartirib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function onSimulate(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!testText.trim()) return;
    setBusy(true);
    try {
      const data = await api.simulateConversation({
        text: testText.trim(),
        language: /[а-яё]/i.test(testText) ? "ru" : "uz",
        conversationId: detail?.channel === "demo" ? detail.id : undefined,
      });
      setTestText("");
      setTestOpen(false);
      setFilter("ALL");
      await reloadList();
      setSelectedId(data.id);
      setDetail(data);
      setMobileThread(true);
      show("success", "AI sinov xabari yuborildi.");
    } catch {
      show("danger", "AI sinovini ishga tushirib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Chatlar">
      {toast}
      <div className={`shifo-chats ${mobileThread ? "shifo-chats-mobile-thread" : ""}`}>
        <aside className="shifo-chats-inbox">
          <div className="shifo-chats-inbox-head">
            <form
              className="shifo-search"
              onSubmit={(event) => {
                event.preventDefault();
                void reloadList();
              }}
            >
              <Search size={16} aria-hidden="true" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Qidirish..."
                aria-label="Chat qidiruv"
              />
            </form>
            <Button
              type="button"
              variant="secondary"
              className="shifo-button-sm"
              onClick={() => setTestOpen(true)}
            >
              <Sparkles size={14} aria-hidden="true" />
              AI sinov chati
            </Button>
          </div>
          <div className="shifo-chats-filters" role="tablist" aria-label="Filtr">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={filter === item.id}
                className={filter === item.id ? "active" : ""}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {!listLoaded ? (
            <ChatsSkeleton />
          ) : (
          <ul className="shifo-chats-list">
            {items.length === 0 ? (
              <li className="shifo-empty-state">Hozircha chat yo&apos;q.</li>
            ) : (
              items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`shifo-chat-row ${selectedId === item.id ? "active" : ""}`}
                    onClick={() => void openConversation(item.id)}
                  >
                    <div className="shifo-chat-row-top">
                      <strong>{item.patientName ?? item.externalUserName ?? "Noma'lum"}</strong>
                      <span>{formatTime(item.lastMessageAt)}</span>
                    </div>
                    <p>{item.preview ?? "—"}</p>
                    <div className="shifo-chat-row-meta">
                      <Badge
                        tone={
                          item.status === "handed_off"
                            ? "warning"
                            : item.status === "ai_active"
                              ? "info"
                              : "neutral"
                        }
                      >
                        {CONVERSATION_STATUS_LABEL[item.status]}
                      </Badge>
                      {item.channel === "instagram" ? (
                        <Badge tone="info">
                          <Camera size={12} aria-hidden="true" /> Instagram
                        </Badge>
                      ) : item.channel === "telegram_business" ? (
                        <Badge tone="neutral">Telegram</Badge>
                      ) : null}
                      {item.emergencyFlagged ? (
                        <Badge tone="danger">103</Badge>
                      ) : null}
                      {item.unreadCount ? (
                        <span className="shifo-unread">{item.unreadCount}</span>
                      ) : null}
                    </div>
                  </button>
                </li>
              ))
            )}
          </ul>
          )}
        </aside>

        <section className="shifo-chats-thread" aria-live="polite">
          {!detail ? (
            <div className="shifo-empty-state">
              <Bot size={28} aria-hidden="true" />
              <p>Suhbatni tanlang yoki AI sinovini boshlang.</p>
            </div>
          ) : (
            <>
              <div className="shifo-thread-head">
                <button
                  type="button"
                  className="shifo-thread-back"
                  onClick={() => setMobileThread(false)}
                >
                  Orqaga
                </button>
                <div>
                  <h2>{detail.patientName ?? detail.externalUserName ?? "Suhbat"}</h2>
                  <p>
                    {channelLabel(detail.channel)} ·{" "}
                    {detail.within24hWindow ? "24 soat oynasi ochiq" : "24 soat oynasi yopiq"}
                  </p>
                </div>
                <div className="shifo-thread-actions">
                  {detail.emergencyFlagged ? (
                    <Badge tone="danger">
                      <AlertTriangle size={12} aria-hidden="true" /> 103
                    </Badge>
                  ) : null}
                  <Badge tone={detail.status === "handed_off" ? "warning" : "info"}>
                    {detail.status === "handed_off" ? "Shifokorga uzatilgan" : "AI faol"}
                  </Badge>
                  {detail.status === "handed_off" ? (
                    <Button
                      type="button"
                      variant="secondary"
                      className="shifo-button-sm"
                      disabled={busy}
                      onClick={() => void onHandoff("AI_ACTIVE")}
                    >
                      AI ga qaytarish
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      className="shifo-button-sm"
                      disabled={busy}
                      onClick={() => void onHandoff("HANDED_OFF")}
                    >
                      O&apos;zim olaman
                    </Button>
                  )}
                </div>
              </div>

              {detail.linkedPatient ? (
                <Card className="shifo-thread-patient">
                  <div>
                    <strong>{detail.linkedPatient.fullName}</strong>
                    <p>{detail.linkedPatient.phoneE164 ?? "Telefon yo'q"}</p>
                  </div>
                  <Link
                    href={`/patients/${detail.linkedPatient.id}`}
                    className="shifo-button shifo-button-secondary shifo-button-sm"
                  >
                    Bemor kartasi
                  </Link>
                </Card>
              ) : null}

              {detail.handoffReason ? (
                <div className="shifo-thread-banner" role="status">
                  Uzatish sababi: {detail.handoffReason}
                </div>
              ) : null}

              <ul className="shifo-thread-messages">
                {detail.messages.map((message) => (
                  <li
                    key={message.id}
                    className={`shifo-bubble shifo-bubble-${message.senderType}`}
                  >
                    <span className="shifo-bubble-meta">
                      {senderLabel(message.senderType)} · {formatTime(message.createdAt)}
                    </span>
                    <p>{message.body}</p>
                    {message.deliveryStatus === "failed" ? (
                      <span className="shifo-bubble-failed">Yuborilmadi</span>
                    ) : null}
                  </li>
                ))}
              </ul>

              <form className="shifo-thread-composer" onSubmit={(event) => void onReply(event)}>
                <Input
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  placeholder="Javob yozing..."
                  aria-label="Javob"
                />
                <Button type="submit" loading={busy} disabled={!reply.trim()}>
                  <Send size={16} aria-hidden="true" />
                  Yuborish
                </Button>
              </form>
            </>
          )}
        </section>
      </div>

      {testOpen ? (
        <div className="shifo-modal-backdrop" role="dialog" aria-modal="true">
          <Card className="shifo-modal">
            <h2>AI sinov chati</h2>
            <p>Gemini (yoki mock) bilan o&apos;zbek/rus tilida sinab ko&apos;ring.</p>
            <form className="shifo-stack" onSubmit={(event) => void onSimulate(event)}>
              <Input
                value={testText}
                onChange={(event) => setTestText(event.target.value)}
                placeholder="Masalan: Ertaga plomba uchun bo'sh vaqt bormi?"
              />
              <div className="shifo-modal-actions">
                <Button type="button" variant="secondary" onClick={() => setTestOpen(false)}>
                  Yopish
                </Button>
                <Button type="submit" loading={busy} disabled={!testText.trim()}>
                  Yuborish
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
