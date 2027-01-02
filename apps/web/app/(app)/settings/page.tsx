"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  Building2,
  Sparkles,
  CalendarClock,
  Globe,
  LogOut,
  Camera,
  MessageCircle,
  Receipt,
  Send,
  KeyRound,
} from "lucide-react";
import type { InstagramConnection, TelegramConnectionStatus } from "@shifoai/schemas";
import { instagramStatusLabel, instagramStatusTone } from "../../../lib/instagram-status";
import { AppShell } from "../../../components/app-shell";
import { ListGroup, ListItem, ListRow } from "../../../components/list-row";
import { useAuth } from "../../../lib/auth-context";
import { telegramStatusLabel, telegramStatusTone } from "../../../lib/telegram-status";

export default function SettingsPage() {
  const router = useRouter();
  const { logout, api, loading: authLoading, accessToken } = useAuth();
  const [telegramStatus, setTelegramStatus] = useState<TelegramConnectionStatus | null>(null);
  const [instagram, setInstagram] = useState<InstagramConnection | null>(null);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const connection = await api.getTelegramConnection();
        if (!cancelled) setTelegramStatus(connection.status);
      } catch {
        if (!cancelled) setTelegramStatus("disconnected");
      }
      try {
        const next = await api.getInstagramConnection();
        if (!cancelled) setInstagram(next);
      } catch {
        if (!cancelled) {
          setInstagram({
            configured: false,
            webhookUrl: null,
            redirectUri: "/api/v1/channels/instagram/callback",
            connected: false,
            isEnabled: false,
            username: null,
            igAccountId: null,
            tokenExpiresAt: null,
            lastWebhookAt: null,
            status: "disconnected",
            displayName: null,
            webhookSubscribed: false,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api]);

  return (
    <AppShell title="Sozlamalar">
      <div className="shifo-settings-index">
        <div className="shifo-settings-col">
          <ListGroup title="Kabinet">
            <ListItem>
              <ListRow icon={Building2} label="Kabinet ma'lumotlari" href="/settings/clinic" />
            </ListItem>
            <ListItem>
              <ListRow icon={Receipt} label="Xizmatlar va narxlar" href="/settings/services" />
            </ListItem>
            <ListItem>
              <ListRow
                icon={CalendarClock}
                label="Ish vaqti va tanaffuslar"
                href="/settings/working-hours"
              />
            </ListItem>
          </ListGroup>

          <ListGroup title="Kanallar">
            <ListItem>
              <ListRow
                icon={Send}
                label="Telegram Business"
                href="/settings/telegram"
                badgeLabel={telegramStatus ? telegramStatusLabel(telegramStatus) : "…"}
                badgeTone={telegramStatus ? telegramStatusTone(telegramStatus) : "neutral"}
              />
            </ListItem>
            <ListItem>
              <ListRow
                icon={Camera}
                label="Instagram Direct"
                href="/settings/instagram"
                badgeLabel={instagram ? instagramStatusLabel(instagram) : "…"}
                badgeTone={instagram ? instagramStatusTone(instagram) : "neutral"}
              />
            </ListItem>
            <ListItem>
              <ListRow icon={MessageCircle} label="Shifokor Telegram boti" href="/settings/notifications" />
            </ListItem>
          </ListGroup>
        </div>

        <div className="shifo-settings-col">
          <ListGroup title="AI va xabarlar">
            <ListItem>
              <ListRow
                icon={Bot}
                label="Bildirishnomalar va AI"
                href="/settings/notifications"
              />
            </ListItem>
            <ListItem>
              <ListRow icon={Sparkles} label="Shifokor uslubi" href="/settings/ai-style" />
            </ListItem>
          </ListGroup>

          <ListGroup title="Hisob">
            <ListItem>
              <ListRow icon={Globe} label="Til" value="O'zbekcha" disabled />
            </ListItem>
            <ListItem>
              <ListRow icon={KeyRound} label="Xavfsizlik / Kirish usullari" href="/settings/security" />
            </ListItem>
            <ListItem>
              <ListRow icon={KeyRound} label="Parolni o'zgartirish" href="/settings/password" />
            </ListItem>
            <ListItem>
              <ListRow
                icon={LogOut}
                label="Chiqish"
                danger
                hideChevron
                onClick={() => {
                  void (async () => {
                    await logout();
                    router.replace("/login");
                  })();
                }}
              />
            </ListItem>
          </ListGroup>
        </div>
      </div>
    </AppShell>
  );
}
