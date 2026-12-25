import ui from "@opencode/ui";
import { SIZE, TEXTSIZE, unreadNoticeCount } from "../components/components";
import type { AppContext } from "../components/state";
import type { NoticeState, SystemNotice } from "../components/types";

const EMPTY: NoticeState = { active: [], history: [], lastSeenAt: 0 };

function activeRow(notice: SystemNotice): UiNode {
  return ui.row({ align: "center", gap: SIZE.sm, w: "full", pad: SIZE.default }, [
    ui.icon("circle-exclamation", { size: TEXTSIZE.xl, tone: "warning" }),
    ui.text(notice.message, {
      size: TEXTSIZE.default,
      color: "text-strong",
      grow: 1,
      maxLines: 3,
      wrap: true,
      h: "full",
    }),
  ]);
}

function historyRow(_app: AppContext, notice: SystemNotice): UiNode {
  return ui.row({ align: "center", gap: SIZE.sm, w: "full", pad: SIZE.default }, [
    ui.icon("check", { size: TEXTSIZE.xl, tone: "success" }),
    ui.text(notice.message, {
      size: TEXTSIZE.default,
      color: "text-weak",
      grow: 1,
      maxLines: 3,
      wrap: true,
    }),
  ]);
}

export function renderNotification(_view: View, app: AppContext): UiNode {
  const t = app.t;
  const notices = app.snapshot()?.notifications ?? EMPTY;
  const unread = unreadNoticeCount(notices);

  const body: UiNode[] = [];
  if (notices.active.length === 0 && notices.history.length === 0) {
    body.push(
      ui.col({ align: "center", justify: "center", py: SIZE.xl, w: "full" }, [
        ui.text(t("notifications.empty"), { size: TEXTSIZE.default, color: "text-weak" }),
      ]),
    );
  }
  if (notices.active.length > 0) {
    body.push(
      ui.col({}, [
        ui.text(t("notifications.active"), {
          size: TEXTSIZE.default,
          weight: "medium",
          color: "text-weak",
        }),
        ui.col({}, [
          ...notices.active.flatMap((notice, index) => {
            const nodes: UiNode[] = [activeRow(notice)];
            if (index < notices.active.length - 1) nodes.push(ui.divider({ w: "full" }));
            return nodes;
          }),
        ]),
      ]),
    );
  }
  if (notices.history.length > 0) {
    body.push(
      ui.col({}, [
        ui.text(t("notifications.history"), {
          size: TEXTSIZE.default,
          weight: "medium",
          color: "text-weak",
        }),
        ui.col({}, [
          ...notices.history.flatMap((notice, index) => {
            const nodes: UiNode[] = [historyRow(app, notice)];
            if (index < notices.history.length - 1) nodes.push(ui.divider({ w: "full" }));
            return nodes;
          }),
        ]),
      ]),
    );
  }

  return ui.col(
    {
      minW: 360,
      maxW: 400,
      w: "full",
      h: "full",
      maxH: 480,
      px: SIZE["2xs"],
      fill: "surface-1",
      radius: SIZE.lg,
      border: "border-weak",
      shadow: "raised",
      clip: true,
    },
    [
      ui.row(
        {
          align: "center",
          justify: "between",
          gap: SIZE.default,
          w: "full",
          pad: SIZE.default,
        },
        [
          ui.text(t("notifications.title"), {
            size: TEXTSIZE.xl,
            weight: "semibold",
            color: "text-strong",
          }),
          ui.button({
            variant: "outline",
            text: "Mark all as read",
            disabled: unread === 0,
            onPress: () => {
              app.markNotificationsSeen();
            },
          }),
          // ...(unread > 0
          //   ? [ui.badge({ text: t("notifications.unread", { count: unread }), variant: "accent" })]
          //   : []),
        ],
      ),
      ui.divider(),
      ui.col(
        {
          gap: SIZE.xl,
          w: "full",
          pad: SIZE.default,
          fill: "bg-base",
          grow: 1,
          h: "full",
          minH: 300,
          maxH: 320,
          scrollY: true,
        },
        body,
      ),
    ],
  );
}
