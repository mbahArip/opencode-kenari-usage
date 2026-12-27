import ui from "@opencode/ui";
import { Header, SIZE, TEXTSIZE } from "../components/components";
import { type AppContext, updatedLabel } from "../components/state";
import { renderCatalog } from "./catalog";
import { renderUsage } from "./usage";

export function renderPanel(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  const t = app.t;
  const tab = app.uiState.panelTab;

  const header = ui.row(
    {
      align: "center",
      gap: SIZE.default,
      w: "full",
      justify: "between",
    },
    [
      Header(app),
      ui.row({ align: "center", gap: SIZE.default }, [
        ui.text(snapshot ? updatedLabel(app, snapshot.fetchedAt) : t("loading"), {
          size: TEXTSIZE.sm,
          color: "text-weak",
        }),
        ...(app.isRefreshing()
          ? [ui.loader({ size: TEXTSIZE.lg })]
          : [
              ui.tooltip({}, [
                ui.iconButton({
                  key: "ocku:panel-refresh",
                  icon: "refresh",
                  label: t("action.refresh"),
                  onPress: () => app.refresh(),
                }),
                ui.text(t("action.refresh")),
              ]),
            ]),
      ]),
    ],
  );

  const tabs = ui.box({}, [
    ui.frame(
      {
        direction: "row",
        gap: SIZE.sm,
        w: "full",
        cols: 2,
        fill: "bg-base",
        pad: SIZE.xs,
        radius: SIZE.default,
        border: "border-base",
      },
      [
        ui.button({
          key: "ocku:panel-usage",
          text: t("panel.tab.usage"),
          icon: "prompt",
          variant: tab === "usage" ? "neutral" : "ghost",
          size: "small",
          onPress: () => {
            app.uiState.panelTab = "usage";
            app.fireUi();
          },
        }),
        ui.button({
          key: "ocku:panel-models",
          text: t("panel.tab.models"),
          icon: "providers",
          variant: tab === "models" ? "neutral" : "ghost",
          size: "small",
          onPress: () => {
            app.uiState.panelTab = "models";
            app.fireUi();
          },
        }),
      ],
    ),
  ]);

  return ui.col(
    {
      w: "full",
      h: "full",
    },
    [
      ui.col(
        {
          px: SIZE.lg,
          py: SIZE.default,
          gap: SIZE.default,
        },
        [header, tabs],
      ),
      ui.divider(),
      ui.col(
        {
          gap: SIZE.xl,
          w: "full",
          h: "full",
          scrollY: true,
          fill: "bg-base",
        },
        [tab === "usage" ? renderUsage(view, app) : renderCatalog(view, app)],
      ),
    ],
  );
}
