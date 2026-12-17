"use client";

import { useRouter } from "next/navigation";
import {
  Bot,
  Building2,
  CalendarClock,
  Globe,
  LogOut,
  MessageCircle,
  Receipt,
  Send,
} from "lucide-react";
import { AppShell } from "../../../components/app-shell";
import { ListGroup, ListItem, ListRow } from "../../../components/list-row";
import { useAuth } from "../../../lib/auth-context";

const SOON = "Tez kunda";

export default function SettingsPage() {
  const router = useRouter();
  const { logout } = useAuth();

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
              <ListRow icon={Send} label="Telegram Business" value={SOON} disabled />
            </ListItem>
            <ListItem>
              <ListRow icon={MessageCircle} label="Doktor boti" value={SOON} disabled />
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
          </ListGroup>

          <ListGroup title="Hisob">
            <ListItem>
              <ListRow icon={Globe} label="Til" value="O'zbekcha" disabled />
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
