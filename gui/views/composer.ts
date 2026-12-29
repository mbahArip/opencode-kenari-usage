import ui from "@opencode/ui";
import {
  cachePriceContent,
  KENARI_ICON_BW,
  priceRichItems,
  promoText,
  QUOTA_TONE_COLOR,
  quotaFillFraction,
  quotaFillPct,
  SIZE,
  TEXTSIZE,
  unreadNoticeCount,
} from "../components/components";
import { formatElapsed } from "../components/format";
import type { MessageKey } from "../components/i18n";
import { MASCOT_VARIANTS, mascotStateFor } from "../components/mascot";
import type { AppContext, MascotState } from "../components/state";

function usageIndicator(app: AppContext, which: "week" | "month"): UiNode | null {
  const snapshot = app.snapshot();
  const label = app.t(which === "week" ? "pill.weekly" : "pill.monthly");
  const style = snapshot?.settings.indicator ?? "ring";
  const direction = snapshot?.settings.indicatorDirection ?? "remaining";
  if (!snapshot?.ready) {
    return style === "ring"
      ? ui.row(
          {
            align: "center",
            px: SIZE.default,
            py: SIZE.sm,
            radius: SIZE.default,
            gap: SIZE.default,
            fill: "surface-1",
            shadow: "raised",
          },
          [
            ui.loader(),
            ui.shimmer(label),
            ui.badge({
              text: `-`,
              variant: "subtle",
            }),
          ],
        )
      : ui.col(
          {
            align: "center",
            px: SIZE.default,
            py: SIZE["2xs"],
            radius: SIZE.default,
            gap: SIZE["2xs"],
            fill: "surface-1",
            shadow: "raised",
          },
          [
            ui.row({ align: "center", justify: "between", gap: SIZE.default, minW: 128 }, [
              ui.text(label, {
                color: "text-muted",
              }),
              ui.loader(),
            ]),
            ui.progressBar({
              indeterminate: true,
              tone: "neutral",
            }),
          ],
        );
  }
  const window = snapshot.plan?.windows[which];
  if (!window) return null;
  const resetAt = window.resetsAt ? new Date(window.resetsAt) : null;
  const fillFrac = quotaFillFraction(direction, window.usedFrac);
  const fillPct = quotaFillPct(direction, window.usedPct);
  const statusRing: Color = QUOTA_TONE_COLOR[window.tone];
  const statusBar: Tone = window.tone;
  const when = resetAt
    ? formatElapsed(resetAt.getTime() - app.now(), snapshot.settings.language)
    : null;
  const tooltipText = resetAt
    ? app.t(direction === "used" ? "pill.usedReset" : "pill.remainingReset", {
        pct: fillPct,
        when: when ?? app.t("duration.now"),
      })
    : app.t(direction === "used" ? "pill.usedResetNow" : "pill.remainingResetNow", {
        pct: fillPct,
      });

  return ui.tooltip({}, [
    style === "ring"
      ? ui.row(
          {
            align: "center",
            px: SIZE.default,
            py: SIZE.sm,
            radius: SIZE.default,
            gap: SIZE.default,
            fill: "surface-1",
            shadow: "raised",
          },
          [
            ui.progressCircle({
              percentage: fillFrac * 100,
              progress: statusRing,
            }),
            ui.text(label),
            ui.badge({
              text: `${fillPct}%`,
              variant: "subtle",
            }),
          ],
        )
      : ui.col(
          {
            align: "center",
            px: SIZE.default,
            py: SIZE["2xs"],
            radius: SIZE.default,
            gap: SIZE["2xs"],
            fill: "surface-1",
            shadow: "raised",
          },
          [
            ui.row({ align: "center", justify: "between", gap: SIZE.default, minW: 128 }, [
              ui.text(label, {
                color: "text-muted",
              }),
              ui.badge({
                text: `${fillPct}%`,
                variant: "subtle",
              }),
            ]),
            ui.progressBar({
              max: 1,
              value: fillFrac,
              tone: statusBar,
            }),
          ],
        ),
    ui.text(tooltipText),
  ]);
}
function mascotTooltipKey(state: MascotState, variant: number, app: AppContext): string {
  // Every mascot.{state}.{0..2} key exists in both catalogs; mascot.test.ts checks the set.
  const text = app.t(`mascot.${state}.${variant}` as MessageKey);
  return text.length > 0 ? text : app.t("pill.usage");
}

function mascotAnimation(state: MascotState, app: AppContext) {
  // Re-roll the variant only on state change so the tooltip text stays stable
  // across the 1s ticker renders instead of reshuffling every second.
  if (app.uiState.mascotState !== state) {
    app.uiState.mascotState = state;
    app.uiState.mascotVariant = Math.floor(Math.random() * MASCOT_VARIANTS);
    if (state === "done") app.uiState.mascotDoneAt = app.now();
  }
  const variant = app.uiState.mascotVariant;

  return ui.tooltip({}, [
    ui.image({
      key: `ocku:animation-${state}`,
      src: `animations/kenari-${state}.gif`,
      h: SIZE["3xl"],
      pin: {
        bottom: SIZE["2xs"],
      },
    }),
    ui.text(mascotTooltipKey(state, variant, app)),
  ]);
}

export function renderComposer(
  _view: View,
  app: AppContext,
  props: ComposerBeforeSlotProps,
): UiNode {
  const snapshot = app.snapshot();
  const session = props.sessionId
    ? app.sessions.Get(props.sessionId, props.server)
    : app.sessions.Routed();
  const state = mascotStateFor(
    session,
    app.uiState.mascotState,
    app.now(),
    app.uiState.mascotDoneAt,
  );
  const unreadNotificationCount = unreadNoticeCount(snapshot?.notifications);

  const children = [];

  // Left side (Popover)
  children.push(
    ui.row({ gap: SIZE.sm, justify: "start", align: "end" }, [
      ui.tooltip({}, [
        ui.box(
          {
            key: "ocku:composer-popover",
            align: "center",
            px: SIZE.default,
            py: SIZE.sm,
            radius: SIZE.default,
            gap: SIZE.sm,
            fill: "surface-1",
            hover: "surface-hover",
            press: "surface-press",
            shadow: "raised",
            role: "button",
            onPress: () => {
              app.popover.Open({
                id: "ocku:popover-usage",
                anchorKey: "ocku:composer-popover",
                gap: SIZE.default,
                side: "top",
              });
            },
          },
          [ui.icon(KENARI_ICON_BW, { size: TEXTSIZE.lg }), ui.text(app.t("pill.usage"))],
        ),
        ui.text(app.t("pill.openUsage")),
      ]),
      mascotAnimation(state, app),
    ]),
  );

  // Right side (Indicator)
  children.push(
    ui.row({ gap: SIZE.sm, justify: "end", align: "end" }, [
      usageIndicator(app, "week"),
      usageIndicator(app, "month"),
      ui.box(
        {
          key: "ocku:composer-extra",
          radius: SIZE.default,
          gap: SIZE["2xs"],
          fill: "surface-1",
          shadow: "raised",
          role: "button",
        },
        [
          ui.tooltip({}, [
            ui.box({}, [
              ui.iconButton({
                key: "ocku:composer-notification",
                icon: "ocku:bell",
                menuTrigger: true,
                variant: unreadNotificationCount === 0 ? "ghost" : "primary",
                onPress: () => {
                  app.markNotificationsSeen();
                  app.popover.Open({
                    id: "ocku:popover-notifications",
                    anchorKey: "ocku:composer-notification",
                    gap: SIZE.default,
                    side: "top",
                  });
                },
              }),
              ui.box({
                w: SIZE.sm,
                h: SIZE.sm,
                fill: "status-danger",
                radius: SIZE.xl,
                focusable: false,
                opacity: unreadNotificationCount === 0 ? 0 : 1,
                pin: {
                  right: SIZE["2xs"],
                  top: SIZE["2xs"],
                },
              }),
            ]),
            ui.text(app.t("notifications.open", { count: unreadNotificationCount })),
          ]),
          ui.tooltip({}, [
            ui.iconButton({
              key: "ocku:composer-settings",
              icon: "settings-gear",
              onPress: () => {
                app.layout.OpenSettings("ocku:settings");
              },
            }),
            ui.text(app.t("error.openSettings")),
          ]),
        ],
      ),
    ]),
  );

  return ui.frame(
    {
      direction: "row",
      gap: SIZE.default,
      justify: "between",
      align: snapshot?.settings.indicator === "ring" ? "center" : "end",
    },
    children,
  );
}

export function renderComposerToolbar(_view: View, app: AppContext) {
  const selected = app.composer.Model();
  if (selected?.providerId !== "kenari") return;
  const snapshot = app.snapshot();
  const modelsCatalogue = snapshot?.catalog ?? [];
  const currentModel = modelsCatalogue.find((model) => model.id === selected.modelId);
  if (!currentModel) return;

  const inputModalities: UiNode[] = [
    ui.tooltip({ side: "top" }, [
      ui.icon("outline-text", {
        color: currentModel.inputModalities.includes("text") ? "text-base" : "text-weaker",
        size: TEXTSIZE.lg,
      }),
      ui.text(app.t("toolbar.modality.text")),
    ]),
    ui.tooltip({ side: "top" }, [
      ui.icon("outline-photo", {
        color: currentModel.inputModalities.includes("image") ? "text-base" : "text-weaker",
        size: TEXTSIZE.lg,
      }),
      ui.text(app.t("toolbar.modality.image")),
    ]),
    ui.tooltip({ side: "top" }, [
      ui.icon("file-document", {
        color: currentModel.inputModalities.includes("pdf") ? "text-base" : "text-weaker",
        size: TEXTSIZE.lg,
      }),
      ui.text(app.t("toolbar.modality.pdf")),
    ]),
    ui.tooltip({ side: "top" }, [
      ui.icon("file-document", {
        color: currentModel.inputModalities.includes("file") ? "text-base" : "text-weaker",
        size: TEXTSIZE.lg,
      }),
      ui.text(app.t("toolbar.modality.file")),
    ]),
    ui.tooltip({ side: "top" }, [
      ui.icon("outline-wave-audio", {
        color: currentModel.inputModalities.includes("audio") ? "text-base" : "text-weaker",
        size: TEXTSIZE.lg,
      }),
      ui.text(app.t("toolbar.modality.audio")),
    ]),
    ui.tooltip({ side: "top" }, [
      ui.icon("outline-video", {
        color: currentModel.inputModalities.includes("video") ? "text-base" : "text-weaker",
        size: TEXTSIZE.lg,
      }),
      ui.text(app.t("toolbar.modality.video")),
    ]),
  ];
  const promo = promoText(app, currentModel);

  return ui.row({}, [
    ui.row({ align: "center", justify: "between", gap: SIZE.default, grow: 1 }, [
      ui.row(
        {
          px: SIZE.sm,
          py: SIZE.xs,
          radius: SIZE.default,
          gap: SIZE.xs,
          fill: "surface-1",
          shadow: "raised",
        },
        inputModalities,
      ),
      ui.row(
        {
          align: "center",
          gap: SIZE.sm,
        },
        [
          ...(promo.onSale
            ? [
                ui.row(
                  {
                    px: SIZE.sm,
                    py: SIZE.xs,
                    radius: SIZE.default,
                    gap: SIZE.default,
                    fill: "status-info-bg",
                    shadow: "raised",
                  },
                  [
                    ui.text(promo.label, {
                      size: TEXTSIZE.sm,
                      color: "status-info",
                    }),
                  ],
                ),
              ]
            : []),
          ui.tooltip({ side: "top" }, [
            ui.row(
              {
                px: SIZE.sm,
                py: SIZE.xs,
                radius: SIZE.default,
                gap: SIZE.default,
                fill: "surface-1",
                shadow: "raised",
              },
              [
                ui.text(app.t("toolbar.input"), {
                  color: "text-weak",
                  size: TEXTSIZE.sm,
                  textAlign: "end",
                  weight: "medium",
                }),
                ui.rich(
                  priceRichItems(
                    app,
                    currentModel.pricing.inputPerM,
                    currentModel.originalPricing?.inputPerM,
                  ),
                  {
                    color: "text-weak",
                    size: TEXTSIZE.sm,
                    textAlign: "end",
                    tabular: true,
                  },
                ),
              ],
            ),
            cachePriceContent(app, currentModel),
          ]),
          ui.tooltip({ side: "top" }, [
            ui.row(
              {
                px: SIZE.sm,
                py: SIZE.xs,
                radius: SIZE.default,
                gap: SIZE.default,
                fill: "surface-1",
                shadow: "raised",
              },
              [
                ui.text(app.t("toolbar.output"), {
                  color: "text-weak",
                  size: TEXTSIZE.sm,
                  textAlign: "end",
                  weight: "medium",
                }),
                ui.rich(
                  priceRichItems(
                    app,
                    currentModel.pricing.outputPerM,
                    currentModel.originalPricing?.outputPerM,
                  ),
                  {
                    color: "text-weak",
                    size: TEXTSIZE.sm,
                    textAlign: "end",
                    tabular: true,
                  },
                ),
              ],
            ),
            cachePriceContent(app, currentModel),
          ]),
        ],
      ),
    ]),
  ]);
}
