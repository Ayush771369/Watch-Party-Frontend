\## Project Structure



The projects are maintained in separate directories:



\- \*\*Main frontend:\*\* `D:\\Code Playground\\lumina-main`

&#x20; - Next.js application.

&#x20; - Contains the finalized Lumina landing page.

&#x20; - Contains the Lumina Room Page, which is being developed and refined.



\- \*\*Backend:\*\* `D:\\Code Playground\\bakchodi\\Backend`

&#x20; - Existing FastAPI backend.

&#x20; - Treat as read-only unless a backend change is explicitly approved.



\- \*\*Room Page design reference:\*\* `D:\\Code Playground\\novus-main`

&#x20; - Used exclusively as a visual and component reference for the Lumina Room Page.

&#x20; - The landing page in this project is NOT a design reference.

&#x20; - Do not migrate the landing page or unrelated components from this project.

&#x20; - Treat this directory as strictly read-only.



\## Design Responsibilities



\### Landing Page

\- The Lumina landing page design in `lumina-main` is finalized.

\- Preserve its existing layout, styling, typography, animations, and interactions.

\- Do not redesign or replace it unless explicitly requested.



\### Room Page

\- Use the Room Page in `novus-main` and the user-provided Room Page screenshot as visual references.

\- Recreate the intended visual design inside `lumina-main`.

\- Do not copy mocked or static functionality from the reference project.

\- Use Lumina's existing backend APIs, WebSocket connections, authentication, and application state.

\- Preserve existing functional logic while implementing visual changes.



\## Directory Permissions



\- `lumina-main`: Primary working directory; modifications are permitted when requested.

\- `bakchodi\\Backend`: Read-only by default. Ask before modifying.

\- `novus-main`: Strictly read-only. Never modify this project.

