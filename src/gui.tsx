import { Plugin } from "@opencode/plugin/gui";
import { definition } from "./ui/definition.js";
import { setup } from "./ui/window.js";

export default Plugin.define({ ...definition, setup });
