import plugin from "@opencode/plugin";
import { hasKenariData, KENARI_ICON, QUOTA_RING_ICON } from "./components/components";
import { createState } from "./components/state";
import { renderPanel } from "./views/panel";
import { renderPopover } from "./views/popover";
import { renderSettings, SETTINGS_PAGE_ID } from "./views/settings";

export default plugin.defineWindow((ctx) => {
  const state = createState(ctx);
  const app = state.context;

  const quotaPill = (
    which: "week" | "month",
    labelKey: "pill.weekly" | "pill.monthly",
  ): ComposerPillView | null => {
    const snapshot = app.snapshot();
    const label = app.t(labelKey);
    if (!snapshot?.ready) {
      return { label, icon: QUOTA_RING_ICON, title: app.t("pill.loading") };
    }
    const window = snapshot.plan?.windows[which];
    if (!window) return null;
    return {
      label: `${label} (${window.usedPct}%)`,
      icon: QUOTA_RING_ICON,
      tone: window.tone,
      title: app.t("pill.title", {
        label,
        pct: window.usedPct,
        left: app.money(window.remainingRp),
      }),
    };
  };

  ctx.AddComposerPill({
    id: "quota-detail",
    order: 997,
    show: () => {
      const snapshot = app.snapshot();
      const failed = snapshot !== undefined && !hasKenariData(snapshot);
      const message = failed ? snapshot.errors[0] : undefined;
      return {
        label: app.t("pill.usage"),
        icon: KENARI_ICON,
        ...(message === undefined
          ? { title: app.t("pill.usage") }
          : { tone: "danger" as const, title: message }),
      };
    },
    renderMenu: (view) => view.Memo("popover", app.tickVersion(), () => renderPopover(view, app)),
  });

  ctx.AddComposerPill({
    id: "quota-week",
    order: 998,
    show: () => quotaPill("week", "pill.weekly"),
  });

  ctx.AddComposerPill({
    id: "quota-month",
    order: 999,
    show: () => quotaPill("month", "pill.monthly"),
  });

  ctx.AddPanel({
    id: "kenari",
    title: "Kenari",
    tabTitle: () => app.t("panel.title"),
    description: app.t("panel.description"),
    icon: KENARI_ICON,
    width: 360,
    order: 50,
    render: (view, props) =>
      view.Memo("panel", `${app.panelVersion()}.${props.width}.${props.height}`, () =>
        renderPanel(view, app),
      ),
  });

  ctx.AddSettingsPage({
    id: SETTINGS_PAGE_ID,
    title: app.t("settings.title"),
    description: app.t("settings.description"),
    icon: KENARI_ICON,
    entries: [
      { id: "api-key", title: app.t("settings.apiKey.title") },
      { id: "language", title: app.t("settings.language.title") },
      { id: "currency", title: app.t("settings.currency.title") },
      { id: "refresh", title: app.t("settings.refresh.title") },
      { id: "alerts", title: app.t("settings.alerts.title") },
      { id: "models", title: app.t("settings.sync.title") },
    ],
    render: (view) => view.Memo("settings", app.settingsVersion(), () => renderSettings(view, app)),
  });

  ctx.AddMenuItem({
    menu: "session.panel",
    id: "kenari",
    title: app.t("panel.title"),
    icon: KENARI_ICON,
    order: 50,
    run: () => app.layout.TogglePanel("kenari"),
  });
});
