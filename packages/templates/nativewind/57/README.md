<div align="center">
  <img src="./assets/images/hinthkit-logo.png" alt="HinthKIT" width="96" height="96" />
  <h1>Welcome to HinthKIT</h1>
  <p><strong>Beautiful, accessible UI components for Expo &amp; React Native.</strong><br/>Copy, paste and own every line of code.</p>
</div>

---

This is an [Expo](https://expo.dev) starter, styled with **NativeWind**, that comes pre-wired for
[**HinthKIT**](https://hinthkit.vercel.app) — a shadcn-style component registry for React Native.
The home screen is built from just **5 UI components** so it stays easy to read and easy to make
your own.

## Get started

1. Install dependencies

   ```sh
   npm install
   ```

2. Start the app

   ```sh
   npx expo start
   ```

Then open `src/app/index.tsx` and start editing — the screen live-reloads as you go.

## Add components

HinthKIT copies component source straight into your project so you have full control:

```sh
# add a single component
npx hinth add button

# add several at once
npx hinth add card badge input
```

Components land in `src/components/ui/` and import through the `@/` alias.

## What's inside

| Path | Description |
| --- | --- |
| `src/app/index.tsx` | The **Welcome to HinthKIT** home screen |
| `src/app/explore.tsx` | A docs / feature overview screen |
| `src/components/ui/` | 5 starter components: `logo`, `badge`, `card`, `button`, `github-star-button` |

## Learn more

- 📚 **Documentation:** https://hinthkit.vercel.app/docs
- 🧩 **Components & registry:** https://hinthkit.vercel.app
- ⭐ **Star us on GitHub:** https://github.com/hinthkit/ui

Want a clean slate? Run `npm run reset-project` to move the starter code aside and begin from an
empty `app` directory.
