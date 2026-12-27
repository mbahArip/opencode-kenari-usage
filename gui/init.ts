import plugin from "@opencode/plugin";
import { KENARI_ICON } from "./components/components";
import { createState } from "./components/state";
import { renderComposer, renderComposerToolbar } from "./views/composer";
import { renderNotification } from "./views/notifications";
import { renderPanel } from "./views/panel";
import { renderPopover } from "./views/popover";
import { renderSettings } from "./views/settings";

export default plugin.defineWindow((ctx) => {
  const state = createState(ctx);
  const app = state.context;

  ctx.AddPopover({
    id: "ocku:popover-usage",
    render: (view) => view.Memo("popover", app.tickVersion(), () => renderPopover(view, app)),
  });
  ctx.AddPopover({
    id: "ocku:popover-notifications",
    render: (view) =>
      view.Memo("ocku:popover-notifications", app.tickVersion(), () =>
        renderNotification(view, app),
      ),
  });

  ctx.AddSlot({
    id: "ocku:slot-quota",
    at: "composer.before",
    order: 999,
    render: (view, props) =>
      view.Memo("composer-slot", app.tickVersion(), () => renderComposer(view, app, props)),
  });
  ctx.AddSlot({
    id: "ocku:model-pricing",
    at: "composer.before",
    order: 998,
    render: (view) =>
      view.Memo("composer-toolbar-slot", app.tickVersion(), () => renderComposerToolbar(view, app)),
  });

  ctx.AddPanel({
    id: "panel",
    title: app.t("panel.title"),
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
    id: "ocku:settings",
    title: app.t("settings.title"),
    description: app.t("settings.description"),
    icon: KENARI_ICON,
    entries: [
      { id: "api-key", title: app.t("settings.apiKey.title") },
      { id: "api-key-dashboard", title: app.t("settings.apiKey.linkTitle") },
      { id: "language", title: app.t("settings.language.title") },
      { id: "currency", title: app.t("settings.currency.title") },
      { id: "indicator", title: app.t("settings.indicator.title") },
      { id: "indicator-direction", title: app.t("settings.indicatorDirection.title") },
      { id: "pace-precision", title: app.t("settings.pacePrecision.title") },
      { id: "default-catalog-view", title: app.t("settings.defaultCatalogView.title") },
      { id: "default-panel-metric", title: app.t("settings.defaultPanelMetric.title") },
      { id: "default-panel-range", title: app.t("settings.defaultPanelRange.title") },
      { id: "default-popover-range", title: app.t("settings.defaultPopoverRange.title") },
      { id: "default-panel-tab", title: app.t("settings.defaultPanelTab.title") },
      { id: "refresh", title: app.t("settings.refresh.title") },
      { id: "models", title: app.t("settings.sync.title") },
      { id: "about-version", title: app.t("settings.about.version.title") },
      { id: "about-created-by", title: app.t("settings.about.createdBy.title") },
      { id: "about-repository", title: app.t("settings.about.repository.title") },
      { id: "about-issues", title: app.t("settings.about.issues.title") },
      { id: "about-license", title: app.t("settings.about.license.title") },
    ],
    render: (view) => view.Memo("settings", app.settingsVersion(), () => renderSettings(view, app)),
  });
});
