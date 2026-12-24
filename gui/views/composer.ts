import ui from "@opencode/ui";
import {
  KENARI_ICON,
  QUOTA_TONE_COLOR,
  quotaFillFraction,
  quotaFillPct,
  SIZE,
} from "../components/components";
import { formatElapsed } from "../components/format";
import type { AppContext } from "../components/state";

function usageIndicator(app: AppContext, which: "week" | "month"): UiNode | null {
  const snapshot = app.snapshot();
  const label = app.t(which === "week" ? "pill.weekly" : "pill.monthly");
  const style = snapshot?.settings.indicator ?? "ring";
  const direction = snapshot?.settings.indicatorDirection ?? "remaining";
  if (!snapshot?.ready) {
    return style === "ring"
      ? ui.row(
          {
            gap: SIZE.sm,
            align: "center",
          },
          [
            ui.loader(),
            ui.shimmer(label),
            ui.loader({
              size: SIZE.default,
            }),
          ],
        )
      : ui.col(
          {
            gap: SIZE.xs,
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
    ? formatElapsed(resetAt.getTime() - Date.now(), snapshot.settings.language)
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
            gap: SIZE.sm,
            align: "center",
            pad: SIZE.xs,
            radius: SIZE.xs,
            hover: "surface-hover",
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
            gap: SIZE.xs,
            pad: SIZE.xs,
            radius: SIZE.xs,
            hover: "surface-hover",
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
type MascotState = "idle" | "thinking" | "working" | "error" | "done" | "analyzing";

function mascotStateFor(session: Session | null): MascotState {
  if (!session) return "idle";
  if (session.status === "error") return "error";
  if (session.status === "waiting-permission" || session.status === "waiting-question") {
    return "analyzing";
  }
  if (session.busy) return "working";
  return "idle";
}

function mascotAnimation(state: MascotState) {
  return ui.image({
    key: `ockq:animation`,
    src: `animations/kenari-${state}.gif`,
    h: SIZE["3xl"],
  });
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
  const children = [];

  // Left side (Popover)
  children.push(
    ui.row({ gap: SIZE.sm, justify: "start", align: "center" }, [
      ui.button({
        key: "popover-trigger",
        icon: KENARI_ICON,
        text: app.t("pill.usage"),
        onPress: () => {
          app.popover.Open({
            id: "quota-detail-popover",
            anchorKey: "popover-trigger",
            gap: SIZE.default,
          });
        },
      }),
      ui.tooltip({}, [
        ui.iconButton({
          icon: "settings-gear",
          onPress: () => {
            app.layout.OpenSettings("ockq:settings");
          },
        }),
        ui.text(app.t("error.openSettings")),
      ]),
    ]),
  );

  // Right side (Indicator)
  children.push(
    ui.row({ gap: SIZE.sm, justify: "end", align: "center" }, [
      usageIndicator(app, "week"),
      usageIndicator(app, "month"),
      mascotAnimation(mascotStateFor(session)),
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
