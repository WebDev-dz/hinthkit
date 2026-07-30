# hinthkit

> ⚠️ **Beta.** The CLI is under active development. APIs and components may change.

`hinthkit` is the CLI for **HinthKIT** — premium, responsive, customizable UI components for
**Expo & React Native**, built for Tailwind-based styling systems (**NativeWind** and **Uniwind**).

Inspired by `shadcn/ui`: components are copied into your codebase, so you own the code and can
customize everything.

## Usage

You don't need to install anything — run it with your package manager's runner.

### Initialize a project

Sets up configuration (`hnkt.json`), theme, and the required files.

```sh
npx hinthkit@latest init
# pnpm
pnpm dlx hinthkit@latest init
# bun
bunx --bun hinthkit@latest init
```

The latest Expo SDK template is used by default. To scaffold an Expo SDK 54
starter, pass `--expo-version 54` (works with both NativeWind and Uniwind):

```sh
npx hinthkit@latest init --expo-version 54
```

During beta you can also pin the beta tag explicitly:

```sh
npx hinthkit@beta init
```

> `hnkt` is a shorthand alias for the same CLI, e.g. `npx hnkt@latest init`.

### Add components

```sh
# a single component
npx hinthkit@latest add button

# multiple components
npx hinthkit@latest add input select checkbox
```

Running `add` with no arguments opens an interactive multi-select of all available components.

## What it does

- **`init`** — scaffolds/configures an Expo + NativeWind or Uniwind project (theme, `hnkt.json`,
  metro/tailwind config, global CSS, portal host for overlays, etc.).
- **`add`** — resolves a component and its dependencies from the registry, rewrites import
  aliases to match your project, installs npm dependencies (via `expo install` for Expo
  projects), and writes the files into your components directory.
- **`preset`** — manage theme/color presets.

## Configuration

Components are resolved from the registry at `https://hinthkit.vercel.app/r`. You can point the CLI at a
different registry (a URL, or a local folder for development) with:

```sh
HINTHKIT_REGISTRY_URL=https://your-registry/r npx hinthkit@latest add button
```

## Links

- Documentation: https://hinthkit.vercel.app
- Repository: https://github.com/hinthkit/ui

## License

MIT
