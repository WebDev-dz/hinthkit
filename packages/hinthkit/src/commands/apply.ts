import { Command } from "commander"
import path from "path"
import fs from "fs-extra"
import pc from "picocolors"
import prompts from "prompts"
import { execa } from "execa"

import {
  decodePreset,
  encodePreset,
  isPresetCode,
  PRESET_STYLES,
  FONT_PACKAGES,
  FONT_FAMILIES,
  ICON_PACKAGES,
  RADIUS_VALUES,
  type PresetConfig,
} from "../preset/index.js"
import { DEFAULT_PRESETS } from "../preset/defaults.js"
import { runAdd, getInstalledComponents, resolveAliasPath } from "./add.js"
import { regenerateProjectCss } from "./init.js"
import { snapshotFiles, restoreFiles } from "../utils/file-backup.js"

// ─── apply command ───────────────────────────────────────────────────────────
// Apply a preset code (from the web /create page), a named preset, or a style
// name to the project: update hnkt.json, regenerate global.css, install the
// font, and re-install all installed components in the new style. Icons are
// left untouched (switched manually).

export const apply = new Command()
  .name("apply")
  .description("apply a preset code or style to your project")
  .argument(
    "<code>",
    "preset code from the web, a named preset (e.g. nova, sera), or a style name"
  )
  .option(
    "-c, --cwd <cwd>",
    "the working directory. defaults to the current directory.",
    process.cwd()
  )
  .option("-y, --yes", "skip confirmation prompt", false)
  .option("-f, --force", "proceed even if the git working tree is dirty", false)
  .option(
    "--only <parts>",
    "apply only parts of a preset (comma-separated): theme, colors, font, radius"
  )
  .option(
    "-p, --package-manager <pm>",
    "package manager to use (npm, yarn, pnpm, bun)"
  )
  .action(async (presetArg, opts) => {
    const cwd = path.resolve(opts.cwd)
    const hnktPath = path.join(cwd, "hnkt.json")

    if (!fs.existsSync(hnktPath)) {
      console.error(pc.red("No hnkt.json found. Run 'init' first."))
      process.exit(1)
    }

    // Resolve preset: named preset, preset code, or style name.
    let presetConfig: PresetConfig

    const namedPreset = DEFAULT_PRESETS[presetArg]
    if (namedPreset) {
      const { title, description, ...config } = namedPreset
      presetConfig = config
    } else if (isPresetCode(presetArg)) {
      const decoded = decodePreset(presetArg)
      if (!decoded) {
        console.error(pc.red(`Invalid preset code: ${presetArg}`))
        process.exit(1)
      }
      presetConfig = decoded
    } else if ((PRESET_STYLES as readonly string[]).includes(presetArg)) {
      // Just a style name — use its default preset if available, otherwise encode with defaults.
      const stylePreset = DEFAULT_PRESETS[presetArg]
      if (stylePreset) {
        const { title, description, ...config } = stylePreset
        presetConfig = config
      } else {
        presetConfig = { ...decodePreset(encodePreset({ style: presetArg as PresetConfig["style"] }))! }
      }
    } else {
      console.error(pc.red(`Unknown preset: ${presetArg}`))
      console.error(pc.dim(`Use a named preset (${Object.keys(DEFAULT_PRESETS).join(", ")}), a preset code, or a style name.`))
      process.exit(1)
    }

    // ── Present the decoded preset details to the user ─────────────────────────
    console.log()
    console.log(`  ${pc.bold("Decoded preset:")} ${pc.cyan(presetArg)}`)
    console.log()
    console.log(`  ${pc.dim("style:")}        ${presetConfig.style}`)
    console.log(`  ${pc.dim("baseColor:")}    ${presetConfig.baseColor}`)
    console.log(`  ${pc.dim("theme:")}        ${presetConfig.theme}`)
    console.log(`  ${pc.dim("chartColor:")}   ${presetConfig.chartColor}`)
    console.log(`  ${pc.dim("font:")}         ${presetConfig.font} (${FONT_FAMILIES[presetConfig.font]})`)
    console.log(`  ${pc.dim("iconLibrary:")} ${presetConfig.iconLibrary} (${ICON_PACKAGES[presetConfig.iconLibrary]})`)
    console.log(`  ${pc.dim("radius:")}       ${presetConfig.radius} (${RADIUS_VALUES[presetConfig.radius]})`)

    const hnktConfig = fs.readJsonSync(hnktPath)
    const styleEngine = hnktConfig.styleEngine || "nativewind"

    // Parse --only into the set of dimensions to apply. Undefined = full apply.
    const ONLY_PARTS = ["theme", "colors", "font", "radius"] as const
    let only: Set<string> | undefined
    if (opts.only) {
      const parts = String(opts.only)
        .split(",")
        .map((p: string) => p.trim().toLowerCase())
        .filter(Boolean)
      const invalid = parts.filter((p: string) => !(ONLY_PARTS as readonly string[]).includes(p))
      if (parts.length === 0 || invalid.length > 0) {
        console.error(pc.red(`Invalid --only value: ${opts.only}`))
        console.error(pc.dim(`  Use one or more of: ${ONLY_PARTS.join(", ")}. Example: --only theme,font`))
        process.exit(1)
      }
      only = new Set(parts)
    }

    const wants = (part: string) => !only || only.has(part)
    const reinstall = !only

    // Effective config: a full apply takes everything from the preset; --only
    // keeps current values except for the requested dimensions. Style is never
    // changed by a partial apply (a style change implies a component re-install).
    const effective: PresetConfig = {
      style: only ? (hnktConfig.style || presetConfig.style) : presetConfig.style,
      baseColor: wants("colors") ? presetConfig.baseColor : (hnktConfig.baseColor ?? presetConfig.baseColor),
      theme: wants("theme") ? presetConfig.theme : (hnktConfig.theme ?? presetConfig.theme),
      chartColor: wants("theme") ? presetConfig.chartColor : (hnktConfig.chartColor ?? presetConfig.chartColor),
      font: wants("font") ? presetConfig.font : (hnktConfig.font ?? presetConfig.font),
      iconLibrary: hnktConfig.iconLibrary ?? presetConfig.iconLibrary, // never changed
      radius: wants("radius") ? presetConfig.radius : (hnktConfig.radius ?? presetConfig.radius),
    }

    const row = (label: string, from: any, to: any, extra: string, applies: boolean) => {
      const key = pc.dim((label + ":").padEnd(13))
      if (applies && from !== to) {
        console.log(`  ${key}${from || "—"} → ${pc.green(to)}${extra ? " " + extra : ""}`)
      } else {
        console.log(`  ${key}${(from ?? to) || "—"} ${pc.dim("(unchanged)")}`)
      }
    }

    // Show what will change
    console.log()
    console.log(`  ${pc.bold("Applying to project:")}${only ? pc.dim(`  (only: ${[...only].join(", ")})`) : ""}`)
    console.log()
    row("style", hnktConfig.style, effective.style, "", !only)
    row("baseColor", hnktConfig.baseColor, effective.baseColor, "", wants("colors"))
    row("theme", hnktConfig.theme, effective.theme, "", wants("theme"))
    row("chartColor", hnktConfig.chartColor, effective.chartColor, "", wants("theme"))
    row("font", hnktConfig.font, effective.font, `(${FONT_FAMILIES[effective.font]})`, wants("font"))
    console.log(`  ${pc.dim("iconLibrary:".padEnd(13))}${hnktConfig.iconLibrary || "—"} ${pc.dim("(unchanged — switch icons manually)")}`)
    row("radius", hnktConfig.radius, effective.radius, `(${RADIUS_VALUES[effective.radius]})`, wants("radius"))
    console.log(`  ${pc.dim("engine:".padEnd(13))}${styleEngine} ${pc.dim("(unchanged)")}`)
    console.log()

    // Git-clean guard: apply overwrites CSS and re-installs components.
    if (!opts.force) {
      const dirty = await isGitDirty(cwd)
      if (dirty) {
        console.log(pc.yellow("⚠ Your git working tree has uncommitted changes."))
        console.log(pc.dim("  apply overwrites global.css and re-installs components. Commit or stash first, or pass --force."))
        console.log()
        if (!opts.yes) {
          const { proceed } = await prompts({
            type: "confirm",
            name: "proceed",
            message: "Continue anyway?",
            initial: false,
          })
          if (!proceed) process.exit(0)
        }
      }
    }

    if (!opts.yes) {
      const { proceed } = await prompts({
        type: "confirm",
        name: "proceed",
        message: reinstall
          ? "Apply this preset? (will overwrite styles and re-install components)"
          : "Apply the selected preset parts? (will update styles)",
        initial: true,
      })
      if (!proceed) {
        process.exit(0)
      }
    }

    const cssRelativePath = hnktConfig.tailwind?.css || "src/global.css"
    const cssPath = path.join(cwd, cssRelativePath)
    const packageManager = opts.packageManager || detectPackageManager(cwd)

    // Detect installed components up-front (used by both the snapshot and the
    // re-install step). Reconciles the tracked list with what's on disk.
    const installedComponents = getInstalledComponents(
      cwd,
      hnktConfig.aliases,
      hnktConfig.components || []
    )

    // Snapshot everything present may overwrite so we can roll back on failure.
    const aliases = hnktConfig.aliases || {}
    const snapshotPaths = [hnktPath, cssPath]
    const utilsAlias = resolveAliasPath(cwd, aliases.utils || "@/lib/utils")
    snapshotPaths.push(
      utilsAlias.endsWith(".ts") || utilsAlias.endsWith(".js")
        ? utilsAlias
        : utilsAlias + (hnktConfig.tsx ? ".ts" : ".js")
    )
    const uiDir = resolveAliasPath(cwd, aliases.ui || "@/components/ui")
    if (fs.existsSync(uiDir)) {
      for (const f of fs.readdirSync(uiDir)) snapshotPaths.push(path.join(uiDir, f))
    }
    const backup = snapshotFiles(snapshotPaths)

    try {
      // 1. Update hnkt.json (applied dimensions only; icons untouched).
      hnktConfig.style = effective.style
      hnktConfig.baseColor = effective.baseColor
      hnktConfig.theme = effective.theme
      hnktConfig.chartColor = effective.chartColor
      hnktConfig.font = effective.font
      hnktConfig.radius = effective.radius
      fs.writeJsonSync(hnktPath, hnktConfig, { spaces: 2 })
      console.log(pc.green(`✔ Updated hnkt.json`))

      // 2. Regenerate global.css from the effective config.
      if (fs.existsSync(cssPath)) {
        await regenerateProjectCss({
          projectPath: cwd,
          styleEngine,
          cssRelativePath,
          style: effective.style,
          baseColor: effective.baseColor,
          theme: effective.theme,
          chartColor: effective.chartColor,
          font: effective.font,
          radius: effective.radius,
        })
      }

      // 3. Install the font package when the font is being applied.
      if (wants("font")) {
        const fontPkg = FONT_PACKAGES[effective.font]
        if (fontPkg) {
          console.log(pc.blue(`Installing font: ${pc.cyan(fontPkg)}...`))
          try {
            await execa(packageManager, ["install", fontPkg], { cwd, stdio: "inherit" })
          } catch {
            console.log(pc.yellow(`⚠ Could not install ${fontPkg}. Install manually.`))
          }
        }
      }

      // 4. Icons are intentionally left untouched — switching icon libraries is
      //    manual. Only print a note when the preset's icon library differs.
      const currentIconLibrary = hnktConfig.iconLibrary || "lucide"
      if (presetConfig.iconLibrary !== currentIconLibrary) {
        const iconPkg = ICON_PACKAGES[presetConfig.iconLibrary]
        console.log()
        console.log(pc.yellow(`ℹ This preset's icon library is ${pc.cyan(presetConfig.iconLibrary)}; your project uses ${pc.cyan(currentIconLibrary)}.`))
        console.log(pc.dim(`  Icons are left unchanged. To switch manually: install ${pc.cyan(iconPkg)} and update icon imports.`))
      }

      // 5. Re-install components with the new style (full apply only).
      if (reinstall && installedComponents.length > 0) {
        console.log(pc.blue(`\nRe-installing ${installedComponents.length} component(s) with ${pc.cyan(effective.style)} style...`))
        await runAdd({
          components: installedComponents,
          yes: true,
          overwrite: true,
          cwd,
          packageManager: packageManager as any,
        })
      }
    } catch (err) {
      console.error(pc.red("\n✖ Apply failed — rolling back changes..."))
      restoreFiles(backup)
      console.log(pc.yellow("✔ Restored hnkt.json, global.css, and component files to their previous state."))
      console.error(err instanceof Error ? err.message : String(err))
      process.exit(1)
    }

    console.log()
    console.log(pc.green(`✔ Preset ${pc.cyan(presetArg)} applied successfully! 🎉`))
    console.log()
  })

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function isGitDirty(cwd: string): Promise<boolean> {
  try {
    const { stdout } = await execa("git", ["status", "--porcelain"], { cwd })
    return stdout.trim().length > 0
  } catch {
    // Not a git repo (or git unavailable) — don't block the user.
    return false
  }
}

function detectPackageManager(cwd: string): "npm" | "yarn" | "pnpm" | "bun" {
  if (fs.existsSync(path.join(cwd, "bun.lockb")) || fs.existsSync(path.join(cwd, "bun.lock"))) return "bun"
  if (fs.existsSync(path.join(cwd, "pnpm-lock.yaml"))) return "pnpm"
  if (fs.existsSync(path.join(cwd, "yarn.lock"))) return "yarn"
  if (fs.existsSync(path.join(cwd, "package-lock.json"))) return "npm"
  return "npm"
}
