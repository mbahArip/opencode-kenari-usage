import { Plugin, Store } from "@opencode/plugin/gui";
import { Schema } from "effect";

const ViewState = Schema.Struct({ open: Schema.Array(Schema.String) });

export const definition = Plugin.define({
  stores: {
    view: Store.session(ViewState, { open: [] }),
  },
  i18n: {
    en: {
      "pill.open": "Open details",
      "pill.refresh": "Refresh",
      "kenari.loading": "Loading quota…",
      "kenari.range": "Range",
      "kenari.range.today": "Today",
      "kenari.range.7d": "7 days",
      "kenari.range.30d": "30 days",
      "kenari.usage": "Usage",
      "kenari.ends": "ends",
      "kenari.combinedHint": "Open panel for combined usage",
      "kenari.moreModels": "more models",
      "kenari.showLess": "Show less",
      "kenari.combined": "Combined usage",
      "kenari.combinedUsage": "All providers",
    },
  },
});
