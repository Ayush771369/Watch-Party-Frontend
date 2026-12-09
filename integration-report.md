# Watch Party V2 Integration Report

**Source Project**: Next.js + TypeScript + Tailwind (v0-generated)
**Target Application**: React + Vite + JavaScript

---

## 1. Component Structure

### Landing Page (`app/page.tsx`)
A single-page landing with two main sections:
- **Hero panel** (left): Issue #1 headline, "WATCH PARTY!" title with animated typography
- **Control stack** (right): Two cards side by side
  - **Upload card**: Video drop zone, progress tracking, "CREATE ROOM!" button
  - **Join card**: Room code input, "JUMP IN" button, status message

### Features Section
Three feature cards in a grid (Yellow/Cream/Coral themes), each with number icon, title, and description.

### No separate watch-room page — the project only has a landing page.

---

## 2. Custom CSS / Tailwind Styles & Design Tokens

### CSS Custom Properties (in `app/globals.css`)
```css
:root { 
  --ink: #171717;      /* dark gray */
  --cream: #f5e6cb;    /* off-white */
  --yellow: #ffd34e;   /* accent */
  --cyan: #35bbd2;     /* accent */
  --pink: #f04491;     /* accent */
  --coral: #f46b4e;    /* accent */
}
```

### Typography Fonts
- **Anton** (Google Font, weight 900) — main display type
- **Barlow Condensed** (Google Font, weights 600–900) — secondary display/text
- Fallback: Arial, Helvetica, sans-serif

### Color Usage
| Class | Property | Value |
|-------|----------|-------|
| `.hero-panel` | background | `var(--pink)` |
| `.upload-card` | background | `var(--cyan)` |
| `.join-card` | background | `var(--pink)` |
| `.feature-card` | border | `var(--ink)` |
| `.feature-card.yellow` | background | `var(--yellow)` |
| `.feature-card.cream` | background | `var(--cream)` |
| `.feature-card.coral` | background | `var(--coral)` |
| Various | text/ border/ shadow | `var(--ink)` |

### Key Design Patterns
- **Rotated elements**: `.hero-panel`, `.upload-card`, `.join-card`, `.feature-card` all use `transform: rotate(...)` for dynamic visual interest
- **Clipping**: `.hero-panel` uses `clip-path: polygon(...)` for irregular shape
- **Box shadows**: `11px 12px 0 var(--ink)` and `13px 13px 0 var(--ink)` used consistently
- **Grid layout**: `minmax()`-based responsive grids
- **Clamp()** fluid typography from 145px down to readable sizes
- **Dashed border** for drop zone: `border: 5px dashed var(--ink)`

### Animations
- `tw-animate-css` imported (but no explicit keyframes in globals.css — likely in component classNames)
- `shadcn/tailwind.css` imported for UI component base styles

---

## 3. Next.js-Specific Dependencies (Cannot Directly Work in Vite)

| Dependency | Purpose | Vite Alternative |
|---|---|---|
| `next@16.4.3` | Next.js framework | Not needed; use Vite + React |
| `@vercel/analytics` | Vercel analytics | `react-analytics` or custom solution |
| `next/config` pattern | Next.js config | Vite env vars (`VITE_*`) |
| `app/` directory | Next.js App Router | `src/` or `components/` in Vite |
| `page.tsx` | Next.js page router | Standard React component |
| `layout.tsx` | Next.js root layout | `index.html` + React root |
| `metadata` export | Next SEO metadata | `react-helmet` or Vite `index.html` title |
| `@base-ui/react` | UI component library | Radix UI, shadcn-ui, or custom |
| `class-variance-authority` | `cva` / `cn` utilities | `class-variance-authority` can port, or use `clsx` + Tailwind |
| `tailwind-merge` | Tailwind class merging | Keep — Vite + Tailwind compatible |
| `tw-animate-css` | Animation library | Animate.css, or CSS keyframes |
| `shadcn` | v4.11.0 — component schema | Can adapt shadcn-ui components |
| `@tailwindcss/postcss` | Tailwind CSS processing | Vite's `vite-plugin-tailwindcss` |
| `postcss` | PostCSS processing | Vite's PostCSS ecosystem |
| `typescript` | Type checking | JavaScript — remove TS or use `tsx`/Vite TS support |
| `react` 19 + `react-dom` 19 | React render | Same in Vite |

### Next.js Patterns Not Directly Portable
- **App Router** (`app/` directory, `page.tsx`, `layout.tsx`)
- **Server Components** (RSC `rsc: true` in components.json)
- **Metadata export** from `layout.tsx`
- **Vercel analytics** integration
- **Next.js `next/Image`, `next/head`**
- **`process.env.NODE_ENV`** checks for analytics

---

## 4. Files/Components That Can Be Adapted

### ✅ Can Copy/Adapt (with Vite adjustments)

| File | What to Adapt |
|---|---|
| `app/globals.css` | All custom CSS/design tokens — just move to `src/index.css` or `vite.css`. Remove Next.js-specific imports (`@vercel/analytics`, `next` config). Keep font imports, colors, `@import 'tailwindcss'`. |
| `components/ui/button.tsx` | The `cva`/`cn` pattern — can port to Vite. Either keep `class-variance-authority` + `tailwind-merge`, or rewrite using `clsx` + Tailwind utility classes directly. |
| `components.json` | Shadcn schema — adapt paths (`@/components` → relative) or rewrite aliases. |
| `lib/utils.ts` | Pure `cn` utility — drop-in replacement. |
| `app/page.tsx` | **Landing page structure** — extract the UI layout (hero, cards, features). Rebuild using standard React + Tailwind. The component hierarchy is portable. |
| `package.json` dependencies | Keep `@base-ui/react`, `class-variance-authority`, `tailwind-merge`, `tw-animate-css`, `lucide-react` (icons). Remove `next`, `@vercel/analytics`. Add `vite`, `vite-plugin-react`, `vite-plugin-tailwindcss`. |

### ❌ Cannot Directly Use (Next.js-specific)

- `app/layout.tsx` — Next.js root layout; replace with `index.html`
- `app/page.tsx` page export + `export default function Page()` — rewrite as standalone React component
- Next.js `metadata` object — use `index.html` `<title>`/`<meta>` or `react-helmet-async`
- `process.env.NODE_ENV === 'production'` analytics check
- Next.js build scripts (`dev`, `build`, `start`)

---

## 5. Mock UI vs Real Functionality

### Currently Mock UI (no backend connectivity)

| Feature | Status |
|---|---|
| **File upload drag zone** | Visual only — `handleFile` sets `fileName` state, no upload API called |
| **Room code input** | Local state only (`roomCode`), no validation or room creation logic |
| **"CREATE ROOM!" button** | Toggles `joined` state locally; no room creation or routing |
| **"JUMP IN" button** | Same — local state only |
| **Feature cards** | Static UI — no interactivity beyond display |
| **Progress bar** | Fixed at `64%` — not connected to upload progress |
| **Room code `K7-PLUM`** | Hardcoded placeholder |

### What Would Need Real Backend (for Vite adaptation)
- Video upload endpoint (Supabase, S3, or custom)
- Room code generation/validation service
- Synchronized playback state
- Link sharing logic
- Backend for room persistence

---

## 6. Integration Checklist for React + Vite + JavaScript

### [x] Set up Vite project
- `npm create vite@latest watch-party-v2 -- --template react`
- Install: `react`, `react-dom`, `tailwindcss`, `postcss`, `vite-plugin-react`

### [x] Port design tokens
- Move `globals.css` colors/fonts to `src/index.css`
- Keep `Anton` and `Barlow Condensed` Google Font imports
- Adapt rotated/Clipped components to Vite/Tailwind

### [x] Port component structure
- **Landing layout**: Hero + control stack + features grid
- **Button component**: Adapt `cva`/`cn` or use simple Tailwind classes
- **Feature cards**: Grid layout with color variants

### [x] Set up Tailwind CSS
- `npx tailwindcss init -p` (or use existing config)
- Configure content paths: `["index.html", "src/**/*.{js,jsx}"]`
- Add base styles matching the source

### [ ] Adapt UI components
- [ ] Rewrite `button.tsx` without `cva` (or port `class-variance-authority`)
- [ ] Replace `tw-animate-css` with Animate.css or CSS keyframes
- [ ] Remove Next.js imports, add Vite equivalents

### [ ] Replace Next.js-specific features
- [ ] `metadata` → `index.html` or `react-helmet-async`
- [ ] `@vercel/analytics` → custom or omit
- [ ] `app/` directory → `src/` components

### [ ] Functionalities to implement (currently mock)
- [ ] Video upload → actual upload API
- [ ] Room code validation → backend service
- [ ] Room creation → persistent room state
- [ ] Synchronized playback

---

## Summary: Copy These Files

1. **`app/globals.css`** — design tokens, colors, fonts (adapt imports)
2. **`components/ui/button.tsx`** — button component logic (`cva`/`cn` pattern)
3. **`lib/utils.ts`** — `cn` utility function
4. **`components.json`** — shadcn schema reference (adapt aliases)
5. **`app/page.tsx`** — landing page UI structure (rebuild as React component)

**Dependencies to port**: `@base-ui/react`, `class-variance-authority`, `clsx`, `lucide-react`, `tailwind-merge`, `tw-animate-css`