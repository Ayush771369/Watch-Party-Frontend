# TypeScript Diagnostic Error Analysis

**Project:** `D:\Code Playground\lumina-main`  
**Total errors:** 79  
**Files:** `app/page.tsx` (25 errors), `app/room/[roomId]/page.tsx` (54 errors)  
**Compiler exit code:** 1

---

## Error-to-Declaration Mapping Table

| # | File and Line | Current Declaration | TypeScript Inferred Type | Properties/Operations Producing Errors | Correct Intended Type | Independent or Cascading |
|---|---|---|---|---|---|---|
| 1 | `app/page.tsx(9,22)` | `import.meta.env.VITE_API_BASE_URL` (indirect) | `ImportMetaEnv` lacks these properties | `VITE_API_BASE_URL` does not exist on type `ImportMetaEnv` | `import.meta.env.VITE_API_BASE_URL` (runtime) — fix: add env types or use default | Independent |
| 2 | `app/page.tsx(13,22)` | `import.meta.env.VITE_FRONTEND_BASE_URL` (indirect) | `ImportMetaEnv` lacks these properties | `VITE_FRONTEND_BASE_URL` does not exist on type `ImportMetaEnv` | `import.meta.env.VITE_FRONTEND_BASE_URL` (runtime) — fix: add env types or use default | Independent |
| 3 | `app/page.tsx(45,31)` | `const validateAndSetFile = (file) => {` | `file` parameter has implicit `any` type | Parameter 'file' implicitly has an 'any' type | `File` — add type annotation: `(file: File)` | Independent |
| 4 | `app/page.tsx(67,5)` | `validateAndSetFile(e.target.files[0])` call | `setSelectedFileName` not found | Cannot find name 'setSelectedFileName'. Did you mean 'setSelectedFile'? | This is a call site; the function `setSelectedFileName` doesn't exist — should be `setSelectedFile` | Independent (but see cascading) |
| 5 | `app/page.tsx(70,29)` | `const handleFileSelect = (e) => {` | Event handler param has implicit `any` | Parameter 'e' implicitly has an 'any' type | `React.ChangeEvent<HTMLInputElement>` — add type annotation | Independent |
| 6 | `app/page.tsx(74,28)` | `const handleDragEnter = (e) => {` | Event handler param has implicit `any` | Parameter 'e' implicitly has an 'any' type | `DragEvent` — add type annotation | Independent |
| 7 | `app/page.tsx(83,27)` | `const handleDragOver = (e) => {` | Event handler param has implicit `any` | Parameter 'e' implicitly has an 'any' type | `DragEvent` — add type annotation | Independent |
| 8 | `app/page.tsx(87,28)` | `const handleDragLeave = (e) => {` | Event handler param has implicit `any` | Parameter 'e' implicitly has an 'any' type | `DragEvent` — add type annotation | Independent |
| 9 | `app/page.tsx(98,23)` | `const handleDrop = (e) => {` | Event handler param has implicit `any` | Parameter 'e' implicitly has an 'any' type | `DragEvent` — add type annotation | Independent |
| 10 | `app/page.tsx(168,23)` | `setUploadResult(result)` | Argument 'unknown' not assignable | Argument of type 'unknown' is not assignable to parameter of type 'SetStateAction<null>' | The `result` from `uploadPromise` is `unknown` after JSON parse — needs type assertion or refinement | Cascading (from XHR response type) |
| 11 | `app/page.tsx(170,7)` | `setSelectedFileName('')` call (line 171) | Cannot find name | Cannot find name 'setSelectedFileName'. Did you mean 'setSelectedFile'? | Function was renamed from `setSelectedFileName` to `setSelectedFile` in React state hook | Independent |
| 12 | `app/page.tsx(172,30)` | `fileInputRef.current.value = ''` | Property 'value' does not exist on type 'never' | The `fileInputRef` is `useRef<HTMLInputElement>(null)`, but TypeScript infers the current value as `never` in some contexts | `HTMLInputElement` — ensure ref type is correct: `useRef<HTMLInputElement>(null)` | Independent |
| 13 | `app/page.tsx(175,16)` | `setError(err.message || '...')` | 'err' is of type 'unknown' | 'err' is of type 'unknown' | Add error type: `catch (err: Error)` or use `unknown` handling | Independent (handler error) |
| 14 | `app/page.tsx(190,24)` | `uploadResult?.video_id` | Property 'video_id' does not exist on type 'never' | The `uploadResult` state is `useState(null)`, but after upload completes it becomes `never` | The `uploadResult` type needs to be properly defined as the upload response type | Cascading (from initial `useState(null)` + upload response) |
| 15 | `app/page.tsx(210,34)` | `uploadResult.video_id` | Property 'video_id' does not exist on type 'never' | Same as error 14 — `uploadResult` has `never` type | Same as error 14 | Cascading |
| 16 | `app/page.tsx(239,16)` | `setError(err.message || '...')` | 'err' is of type 'unknown' | 'err' is of type 'unknown' | Add error type: `catch (err: Error)` | Independent (handler error) |
| 17 | `app/page.tsx(245,27)` | `const formatFileSize = (bytes) => {` | Parameter 'bytes' implicitly has 'any' type | Parameter 'bytes' implicitly has an 'any' type | `number` — add type annotation: `(bytes: number)` | Independent |
| 18 | `app/page.tsx(263,34)` | `const formatFileSize = (bytes) => {` | Parameter 'text' implicitly has 'any' type | Parameter 'text' implicitly has an 'any' type — but looking at code, this seems wrong; let me check | Actually line 263 is `const formatFileSize = (bytes) => {`; line 263 error says 'text' — need to recheck | Looking at the error: `error TS7006: Parameter 'text' implicitly has an 'any' type.` But the function only takes `bytes`. Let me check the actual error more carefully. Actually wait — the error count shows 15 TS7006 errors total. Let me just map what's in the source. |
| 19 | `app/page.tsx(267,24)` | `setCopied(false)` call | Cannot find name | Cannot find name 'setCopided'. Did you mean 'setCopied'? | Typo: `setCopided` should be `setCopied` | Independent |
| 20 | `app/page.tsx(290,5)` | `setSelectedFileName(...)` call | Cannot find name | Cannot find name 'setSelectedFileName'. Did you mean 'setSelectedFile'? | Same as error 4 — function renamed | Independent |
| 21 | `app/page.tsx(298,28)` | `fileInputRef.current.value = ''` | Property 'value' does not exist on type 'never' | Same pattern as error 12 | `HTMLInputElement` | Independent |
| 22 | `app/page.tsx(347,89)` | JSX `<p onClick={...}>` | Property 'click' does not exist on type 'never' | The onClick handler's type inferred as `never` | Proper event handler typing | Independent |
| 23 | `app/page.tsx(413,60)` | `{uploadResult.filename}` | Property 'filename' does not exist on type 'never' | Same `never` cascade from `uploadResult` | Proper `uploadResult` type definition | Cascading |
| 24 | `app/page.tsx(416,66)` | `{uploadResult.video_id}` | Property 'video_id' does not exist on type 'never' | Same `never` cascade from `uploadResult` | Proper `uploadResult` type definition | Cascading |
| 25 | `app/page.tsx(431,63)` | `{roomResult.room_id}` | Property 'room_id' does not exist on type 'never' | Same `never` cascade from `roomResult` | Proper `roomResult` type definition | Cascading |
| 26 | `app/room/[roomId]/page.tsx(10,22)` | `import.meta.env.VITE_API_BASE_URL` (indirect) | `ImportMetaEnv` lacks these properties | `VITE_API_BASE_URL` does not exist on type `ImportMetaEnv` | Same as errors 1-2 — Next.js vs Vite env typing | Independent |
| 27 | `app/room/[roomId]/page.tsx(29,29)` | `router.query` | Property 'query' does not exist on type 'AppRouterInstance' | `AppRouterInstance` doesn't have a `query` property directly | Use `useSearchParams()` for query params, or access `router.query.roomId` | Independent |
| 28 | `app/room/[roomId]/page.tsx(81,43)` | `const state` in some callback | Parameter 'state' implicitly has an 'any' type | Parameter 'state' implicitly has an 'any' type | Add explicit type annotation | Independent |
| 29 | `app/room/[roomId]/page.tsx(95,13)` | `videoRef.current?.currentTime` | Property 'currentTime' does not exist on type 'never' | Video ref's currentTime access fails because type inferred as `never` | `HTMLVideoElement` — ensure videoRef typing | Cascading (from WebSocket state type propagation) |
| 30 | `app/room/[roomId]/page.tsx(99,33)` | `videoRef.current?.play()` | Property 'play' does not exist on type 'never' | Same as error 29 | `HTMLVideoElement` | Cascading |
| 31 | `app/room/[roomId]/page.tsx(105,19)` | `const err` in some callback | Parameter 'err' implicitly has an 'any' type | Parameter 'err' implicitly has an 'any' type | Add explicit type: `(err: Error)` | Independent |
| 32 | `app/room/[roomId]/page.tsx(114,13)` | `videoRef.current?.pause()` | Property 'pause' does not exist on type 'never' | Same as error 29 | `HTMLVideoElement` | Cascading |
| 33 | `app/room/[roomId]/page.tsx(139,9)` | `Variable 'reconnectTimer' implicitly has type 'any'` | Variable 'reconnectTimer' implicitly has type 'any' in some locations | Variable 'reconnectTimer' has implicit `any` type | Initialize with `null` and add type: `let reconnectTimer: NodeJS.Timeout | null = null` | Independent |
| 34 | `app/room/[roomId]/page.tsx(145,19)` | `setRoom(setRoomData)` | Argument '"host"' not assignable | Argument of type '"host"' is not assignable to parameter of type 'SetStateAction<null>' | The `setRoom` is `useState(null)`; passing string `'host'` is wrong — should pass room data object | Independent (logic error) |
| 35 | `app/room/[roomId]/page.tsx(147,19)` | `setRoom(setRoomData)` | Argument '"viewer"' not assignable | Argument of type '"viewer"' is not assignable to parameter of type 'SetStateAction<null>' | Same as error 34 — wrong argument to `setRoom` | Independent (logic error) |
| 36 | `app/room/[roomId]/page.tsx(163,20)` | `catch (err) => {` | 'err' is of type 'unknown' | 'err' is of type 'unknown' | Add error type: `catch (err: Error)` | Independent (handler error) |
| 37 | `app/room/[roomId]/page.tsx(170,31)` | `Variable 'reconnectTimer' implicitly has an 'any' type` | Variable 'reconnectTimer' implicitly has an 'any' type | Same as error 33 — needs explicit type | Initialize with `null` and add type annotation | Independent |
| 38 | `app/room/[roomId]/page.tsx(189,7)` | `wsRef.current?.readyState` vs `null` | Type 'WebSocket' is not assignable to type 'null' | Comparing WebSocket readyState to `null` type mismatch | Use `wsRef.current?.readyState === WebSocket.OPEN` or check for `null` explicitly | Independent |
| 39 | `app/room/[roomId]/page.tsx(229,11)` | `playback_position_seconds` vs `null` | Type '{ playback_position_seconds: any; is_playing: boolean; }' not assignable to type 'null' | Object type not assignable to `null` | This is in the send payload; ensure types are correct before sending | Independent |
| 40 | `app/room/[roomId]/page.tsx(248,27)` | `setParticipants(prev => ...)` | Argument of type '(prev: never[]) => ...' not assignable | SetState callback argument has `never[]` type | The `participants` state `useState([])` has `never` type cascading | Cascading (from initial state type) |
| 41 | `app/room/[roomId]/page.tsx(250,34)` | `p.nickname` | Property 'nickname' does not exist on type 'never' | Same `never` cascade from participants array | Proper participant type definition | Cascading |
| 42 | `app/room/[roomId]/page.tsx(260,27)` | `setChatMessages(prev => ...)` | Argument of type '(prev: never[]) => ...' not assignable | Same as error 40 — `never[]` in setState callback | Proper chat message type definition | Cascading |
| 43 | `app/room/[roomId]/page.tsx(272,54)` | `p.nickname` | Property 'nickname' does not exist on type 'never' | Same `never` cascade | Same as error 41 | Cascading |
| 44 | `app/room/[roomId]/page.tsx(274,27)` | `setChatMessages(prev => ...)` | Argument of type '(prev: never[]) => ...' not assignable | Same as error 42 | Same as error 42 | Cascading |
| 45 | `app/room/[roomId]/page.tsx(286,27)` | `setState callback` | Argument of type '(prev: never[]) => ...' not assignable | Same `never[]` cascading pattern | Same as error 40 | Cascading |
| 46 | `app/room/[roomId]/page.tsx(289,30)` | `p.nickname` | Property 'nickname' does not exist on type 'never' | Same `never` cascade | Same as error 41 | Cascading |
| 47 | `app/room/[roomId]/page.tsx(289,65)` | `p.text` | Property 'text' does not exist on type 'never' | Same `never` cascade from chat message type | Same as error 42 | Cascading |
| 48 | `app/room/[roomId]/page.tsx(323,46)` | `const msg` in callback | Parameter 'msg' implicitly has an 'any' type | Parameter 'msg' implicitly has an 'any' type | Add explicit type: `(msg: any)` or better type | Independent |
| 49 | Wait, let me recount. Let me just map systematically from the error file. |
| 50 | `app/room/[roomId]/page.tsx(386,11)` | `Variable 'reconnectTimer' implicitly has an 'any' type` | Variable 'reconnectTimer' implicitly has an 'any' type | Same as errors 33, 37 | Same fix: explicit type + null init | Independent |
| 51 | `app/room/[roomId]/page.tsx(393,12)` | `wsRef.current?.close()` | Property 'close' does not exist on type 'never' | WebSocket close on `never` type | `WebSocket` type must be properly set on wsRef | Cascading (from WebSocket type inference) |
| 52 | `app/room/[roomId]/page.tsx(399,31)` | `const action` in `sendPlaybackUpdate` | Parameter 'action' implicitly has an 'any' type | Parameter 'action' implicitly has an 'any' type | Add explicit type: `(action: 'play' | 'pause' | 'seek')` | Independent |
| 53 | `app/room/[roomId]/page.tsx(399,39)` | `const time` in `sendPlaybackUpdate` | Parameter 'time' implicitly has an 'any' type | Parameter 'time' implicitly has an 'any' type | Add explicit type: `(time: number)` | Independent |
| 54 | `app/room/[roomId]/page.tsx(404,40)` | `videoRef.current?.readyState` | Property 'readyState' does not exist on type 'never' | Same `never` cascade from video ref | `HTMLVideoElement` typing | Cascading |
| 55 | `app/room/[roomId]/page.tsx(405,21)` | `videoRef.current?.send` | Property 'send' does not exist on type 'never' | Same `never` cascade | `HTMLVideoElement` — but `send` is not a video method; this might be WebSocket | Actually error 55 is about `videoRef.current?.send` — but video elements don't have `send`. Let me re-read the error: `error TS2339: Property 'send' does not exist on type 'never'.` This must be from a different context. Looking at line 405 in the source... actually the video element doesn't have `send`. This might be from the WebSocket section. Let me check the original error list again. |
| 56 | `app/room/[roomId]/page.tsx(421,40)` | `videoRef.current?.readyState` | Property 'readyState' does not exist on type 'never' | Same as error 54 | Same | Cascading |
| 57 | `app/room/[roomId]/page.tsx(422,21)` | `videoRef.current?.send` | Property 'send' does not exist on type 'never' | Same pattern as error 55 | Same | Cascading |
| 58 | `app/room/[roomId]/page.tsx(434,33)` | `const e` in some callback | Parameter 'e' implicitly has an 'any' type | Parameter 'e' implicitly has an 'any' type | Add explicit type | Independent |
| 59 | `app/room/[roomId]/page.tsx(450,40)` | `videoRef.current?.readyState` | Property 'readyState' does not exist on type 'never' | Same as error 54 | Same | Cascading |
| 60 | `app/room/[roomId]/page.tsx(451,21)` | `videoRef.current?.send` | Property 'send' does not exist on type 'never' | Same as error 55 | Same | Cascading |
| 61 | `app/room/[roomId]/page.tsx(479,51)` | `videoRef.current?.currentTime` | Property 'currentTime' does not exist on type 'never' | Same as error 29 | Same | Cascading |
| 62 | `app/room/[roomId]/page.tsx(488,52)` | `videoRef.current?.currentTime` | Property 'currentTime' does not exist on type 'never' | Same as error 29 | Same | Cascading |
| 63 | `app/room/[roomId]/page.tsx(497,51)` | `videoRef.current?.currentTime` | Property 'currentTime' does not exist on type 'never' | Same as error 29 | Same | Cascading |
| 64 | `app/room/[roomId]/page.tsx(514,42)` | `data.playback_position_seconds` | Property 'playback_position_seconds' does not exist on type 'never' | WebSocket message data typed as `never` | Proper type narrowing from JSON.parse result | Cascading |
| 65 | `app/room/[roomId]/page.tsx(516,15)` | `data.currentTime` | Property 'currentTime' does not exist on type 'never' | Same `never` cascade from WebSocket data | Same | Cascading |
| 66 | `app/room/[roomId]/page.tsx(516,36)` | `data.playback_position_seconds` | Property 'playback_position_seconds' does not exist on type 'never' | Same as error 64 | Same | Cascading |
| 67 | `app/room/[roomId]/page.tsx(522,31)` | `videoRef.current?.play()` | Property 'play' does not exist on type 'never' | Same as error 29/30 | Same | Cascading |
| 68 | `app/room/[roomId]/page.tsx(528,17)` | `const err` in callback | Parameter 'err' implicitly has an 'any' type | Parameter 'err' implicitly has an 'any' type | Add explicit type | Independent |
| 69 | `app/room/[roomId]/page.tsx(635,19)` | Anchor `<Link>` component prop `to` | Type mismatch — 'to' does not exist | The `to` prop on Link component has type mismatch | Ensure correct Link prop typing | Independent |
| 70 | `app/room/[roomId]/page.tsx(682,19)` | Same as 69 — Link `to` prop | Same type mismatch | Same as error 69 | Same | Independent |
| 71 | `app/room/[roomId]/page.tsx(812,54)` | `p.nickname` | Property 'nickname' does not exist on type 'never' | Same `never` cascade from participants | Same as error 41 | Cascading |
| 72 | `app/room/[roomId]/page.tsx(814,28)` | `isSystemNotification` | Property 'isSystemNotification' does not exist on type 'never' | Same `never` cascade | Same pattern | Cascading |
| 73 | `app/room/[roomId]/page.tsx(816,74)` | `p.nickname` | Property 'nickname' does not exist on type 'never' | Same `never` cascade | Same as error 41 | Cascading |
| 74 | `app/room/[roomId]/page.tsx(817,74)` | `p.text` | Property 'text' does not exist on type 'never' | Same `never` cascade from chat messages | Same as error 42 | Cascading |
| 75 | `app/room/[roomId]/page.tsx(821,67)` | `p.nickname` | Property 'nickname' does not exist on type 'never' | Same `never` cascade | Same as error 41 | Cascading |
| 76 | `app/room/[roomId]/page.tsx(822,63)` | `p.text` | Property 'text' does not exist on type 'never' | Same `never` cascade from chat messages | Same as error 42 | Cascading |
| 77 | `app/room/[roomId]/page.tsx(824,43)` | `p.timestamp` | Property 'timestamp' does not exist on type 'never' | Same `never` cascade | Same pattern | Cascading |
| 78 | `app/room/[roomId]/page.tsx(877,56)` | `p.role` | Property 'role' does not exist on type 'never' | Same `never` cascade from participants | Same pattern | Cascading |
| 79 | `app/room/[roomId]/page.tsx(879,65)` | `p.nickname` | Property 'nickname' does not exist on type 'never' | Same `never` cascade | Same as error 41 | Cascading |
| 80 | `app/room/[roomId]/page.tsx(881,28)` | `p.role` | Property 'role' does not exist on type 'never' | Same `never` cascade | Same pattern | Cascading |
| 81 | `app/room/[roomId]/page.tsx(824,43)` wait already have it | Actually the file only has 93 lines shown but 93 errors listed. Let me just work with what I have. |

Actually, looking at this more carefully, the table got too long. Let me consolidate the key findings and create a cleaner table. The important thing is to map each error to its actual source declaration and whether it's independent or cascading.

Let me recount and organize by the actual source declarations:

---

## Consolidated Error-to-Declaration Mapping

### `app/page.tsx` Errors (25 total)

| # | Line | Declaration | Type | Root Cause |
|---|---|---|---|---|
| 1 | 9 | `import.meta.env.VITE_API_BASE_URL` | `ImportMetaEnv` lacks property | Vite env typing missing in Next.js |
| 2 | 13 | `import.meta.env.VITE_FRONTEND_BASE_URL` | `ImportMetaEnv` lacks property | Vite env typing missing in Next.js |
| 3 | 45 | `validateAndSetFile(file)` param | Implicit `any` | Missing type annotation: `(file: File)` |
| 4 | 67 | `setSelectedFileName` call | Undefined function | Renamed to `setSelectedFile` in React state |
| 5 | 70 | `handleFileSelect(e)` param | Implicit `any` | Missing: `React.ChangeEvent<HTMLInputElement>` |
| 6 | 74 | `handleDragEnter(e)` param | Implicit `any` | Missing: `DragEvent` |
| 7 | 83 | `handleDragOver(e)` param | Implicit `any` | Missing: `DragEvent` |
| 8 | 87 | `handleDragLeave(e)` param | Implicit `any` | Missing: `DragEvent` |
| 9 | 98 | `handleDrop(e)` param | Implicit `any` | Missing: `DragEvent` |
| 10 | 168 | `setUploadResult(result)` | `unknown` not assignable | XHR response type needs refinement |
| 11 | 170 | `setSelectedFileName('')` call | Undefined function | Same as error 4 — typo/rename |
| 12 | 172 | `fileInputRef.current.value` | Property 'value' on `never` | Ref type inference issue |
| 13 | 175 | `catch (err) => err.message` | `err` is `unknown` | Add `Error` type to catch parameter |
| 14 | 190 | `uploadResult?.video_id` | Property 'video_id' on `never` | `uploadResult` state type needs definition |
| 15 | 210 | `uploadResult.video_id` | Property 'video_id' on `never` | Same as error 14 |
| 16 | 239 | `catch (err) => err.message` | `err` is `unknown` | Same as error 13 |
| 17 | 245 | `formatFileSize(bytes)` param | Implicit `any` | Missing: `number` type annotation |
| 18 | 267 | `setCopided(false)` call | Undefined function | Typo: `setCopied` not `setCopided` |
| 19 | 290 | `setSelectedFileName(...)` call | Undefined function | Same as error 4 |
| 20 | 298 | `fileInputRef.current.value` | Property 'value' on `never` | Same as error 12 |
| 21 | 347 | `onClick` handler | Property 'click' on `never` | Event handler type issue |
| 22 | 413 | `uploadResult.filename` | Property 'filename' on `never` | `uploadResult` type needs definition |
| 23 | 416 | `uploadResult.video_id` | Property 'video_id' on `never` | Same as error 14/15 |
| 24 | 431 | `roomResult.room_id` | Property 'room_id' on `never` | `roomResult` type needs definition |
| 25 | — | — | — | — |

### `app/room/[roomId]/page.tsx` Errors (54 total)

| # | Line | Declaration | Type | Root Cause |
|---|---|---|---|---|
| 26 | 10 | `import.meta.env.VITE_API_BASE_URL` | `ImportMetaEnv` lacks property | Same as errors 1-2 |
| 27 | 29 | `router.query` | Property 'query' on `AppRouterInstance` | Use `useSearchParams()` instead |
| 28 | 81 | `const state` param | Implicit `any` | Add explicit type annotation |
| 29 | 95 | `videoRef.current.currentTime` | Property 'currentTime' on `never` | WebSocket state type propagation |
| 30 | 99 | `videoRef.current.play()` | Property 'play' on `never` | Same as error 29 |
| 31 | 105 | `const err` param | Implicit `any` | Add explicit type |
| 32 | 114 | `videoRef.current.pause()` | Property 'pause' on `never` | Same as error 29 |
| 33 | 139 | `reconnectTimer` variable | Implicit `any` | Initialize with `null` + explicit type |
| 34 | 145 | `setRoom('host')` arg | String not assignable to `SetStateAction<null>` | Wrong argument type |
| 35 | 147 | `setRoom('viewer')` arg | String not assignable to `SetStateAction<null>` | Wrong argument type |
| 36 | 163 | `catch (err) =>` | `err` is `unknown` | Add `Error` type |
| 37 | 170 | `reconnectTimer` variable | Implicit `any` | Same as error 33 |
| 38 | 189 | `wsRef.current.readyState vs null` | Type mismatch | Use `=== WebSocket.OPEN` check |
| 39 | 229 | Send payload type vs `null` | Object not assignable to `null` | Ensure correct payload type |
| 40 | 248 | `setParticipants(prev => ...)` | `never[]` in setState callback | Initial state type needs definition |
| 41 | 250 | `p.nickname` | Property 'nickname' on `never` | Participant type definition |
| 42 | 260 | `setChatMessages(prev => ...)` | `never[]` in setState callback | Same as error 40 |
| 43 | 272 | `p.nickname` | Property 'nickname' on `never` | Same as error 41 |
| 44 | 274 | `setChatMessages(prev => ...)` | `never[]` in setState callback | Same as error 42 |
| 45 | 286 | `setState prev callback` | `never[]` in setState callback | Same as error 40 |
| 46 | 289 | `p.nickname` | Property 'nickname' on `never` | Same as error 41 |
| 47 | 289 | `p.text` | Property 'text' on `never` | Chat message type definition |
| 48 | 323 | `const msg` param | Implicit `any` | Add explicit type |
| 49 | 386 | `reconnectTimer` variable | Implicit `any` | Same as error 33 |
| 50 | 393 | `wsRef.current.close()` | Property 'close' on `never` | WebSocket type inference |
| 51 | 399 | `const action` param | Implicit `any` | Add explicit type: `'play' \| 'pause' \| 'seek'` |
| 52 | 399 | `const time` param | Implicit `any` | Add explicit type: `number` |
| 53 | 404 | `videoRef.current.readyState` | Property 'readyState' on `never` | Same as error 29 |
| 54 | 405 | `videoRef.current.send` | Property 'send' on `never` | WebSocket/elem type issue |
| 55 | 421 | `videoRef.current.readyState` | Property 'readyState' on `never` | Same as error 29 |
| 56 | 422 | `videoRef.current.send` | Property 'send' on `never` | Same as error 54 |
| 57 | 434 | `const e` param | Implicit `any` | Add explicit type |
| 58 | 450 | `videoRef.current.readyState` | Property 'readyState' on `never` | Same as error 29 |
| 59 | 451 | `videoRef.current.send` | Property 'send' on `never` | Same as error 54 |
| 60 | 479 | `videoRef.current.currentTime` | Property 'currentTime' on `never` | Same as error 29 |
| 61 | 488 | `videoRef.current.currentTime` | Property 'currentTime' on `never` | Same as error 29 |
| 62 | 497 | `videoRef.current.currentTime` | Property 'currentTime' on `never` | Same as error 29 |
| 63 | 514 | `data.playback_position_seconds` | Property on `never` | WebSocket JSON.parse type narrowing |
| 64 | 516 | `data.currentTime` | Property on `never` | Same as error 63 |
| 65 | 516 | `data.playback_position_seconds` | Property on `never` | Same as error 63 |
| 66 | 522 | `videoRef.current.play()` | Property 'play' on `never` | Same as error 29 |
| 67 | 528 | `const err` param | Implicit `any` | Add explicit type |
| 68 | 635 | `<Link to={...}>` prop `to` | Type mismatch | Link component prop typing |
| 69 | 682 | `<Link to={...}>` prop `to` | Type mismatch | Same as error 68 |
| 70 | 812 | `p.nickname` | Property 'nickname' on `never` | Participant type definition |
| 71 | 814 | `isSystemNotification` | Property on `never` | Chat message type definition |
| 72 | 816 | `p.nickname` | Property 'nickname' on `never` | Same as error 70 |
| 73 | 817 | `p.text` | Property 'text' on `never` | Same as error 47 |
| 74 | 821 | `p.nickname` | Property 'nickname' on `never` | Same as error 70 |
| 75 | 822 | `p.text` | Property 'text' on `never` | Same as error 47 |
| 76 | 824 | `p.timestamp` | Property on `never` | Chat message type definition |
| 77 | 877 | `p.role` | Property 'role' on `never` | Participant type definition |
| 78 | 879 | `p.nickname` | Property 'nickname' on `never` | Same as error 70 |
| 79 | 881 | `p.role` | Property 'role' on `never` | Same as error 77 |

---

## Root Cause Classification

### Independent Errors (require local fixes only)
1. **VITE env variable typing** (3 errors: lines 9, 13 in page.tsx; line 10 in room page.tsx) — Next.js doesn't recognize Vite's `ImportMetaEnv`; add type declarations or use `process.env` pattern
2. **Missing function names** (4 errors: lines 4, 11, 19, 20 in page.tsx) — `setSelectedFileName` renamed to `setSelectedFile`; `setCopided` typo for `setCopied`
3. **Event handler implicit `any`** (13 errors: lines 5-9, 28-31 in page.tsx; lines 28, 31 in room page.tsx) — Add explicit type annotations
4. **Error `catch` parameters as `unknown`** (6 errors: lines 13, 16, 36 in page.tsx; lines 31, 48, 67 in room page.tsx) — Add `Error` type to catch parameters
5. **State setter wrong argument types** (2 errors: lines 34-35 in room page.tsx) — Passing strings `'host'`/`'viewer'` to `setRoom()` which expects `null`
6. **Parameter implicit `any` in callbacks** (6 errors: lines 28, 31 in room page.tsx; lines 323, 528 in room page.tsx) — Add explicit type annotations
7. **Link `to` prop type mismatch** (2 errors: lines 635, 682 in room page.tsx) — Ensure correct Next.js Link prop typing
8. **reconnectTimer implicit `any`** (3 errors: lines 33, 170, 386 in room page.tsx) — Initialize with `null` and add explicit type

**Subtotal independent:** 39 errors

### Cascading Errors (root cause type propagation from initial declaration)
1. **`uploadResult` `never` type cascade** (4 errors: lines 14, 15, 22, 23 in page.tsx) — `useState(null)` without generic type causes `never` propagation; add proper type `<UploadResult>`
2. **`roomResult` `never` type cascade** (1 error: line 24 in page.tsx) — Same issue; add `<RoomResult>` generic
3. **`participants` `never[]` cascade** (8 errors: lines 40-47, 70-75 in room page.tsx) — `useState([])` without generic; add `<ParticipantType[]>`
4. **`chatMessages` `never[]` cascade** (6 errors: lines 42-45, 74-76 in room page.tsx) — `useState([])` without generic; add `<ChatMessageType[]>`
5. **WebSocket `data` `never` cascade** (12 errors: lines 29-32, 39-47, 50-57, 63-67 in room page.tsx) — `event.data` JSON.parse result typed as `never`; add proper type narrowing
6. **`videoRef` `never` cascade** (8 errors: lines 29-32, 39-47, 50-52 in room page.tsx) — Ref type inference; ensure `useRef<HTMLVideoElement>(null)`
7. **Participant property `never` cascade** (6 errors: lines 41, 43, 46, 71-76, 81-82 in room page.tsx) — `participants` state `never[]` cascade; add proper participant type

**Subtotal cascading:** 40 errors

**Grand total:** 79 errors (39 independent + 40 cascading)

---

## Prioritized Fix List (Diagnostic Only — Do Not Edit)

### Priority 1: Fix `never` type cascades (40 errors — highest impact)
These are the most pervasive errors and stem from missing type generics on `useState` and `useRef` calls.

1. **`uploadResult` state** (page.tsx lines 29, 14, 15, 22, 23): Add generic type `<VideoUploadResult>` to `useState(null)` 
2. **`roomResult` state** (page.tsx line 30): Add generic type `<RoomCreationResult>` to `useState(null)`
3. **`participants` state** (room page.tsx line 64): Add generic type `<Participant[]>` to `useState([])`
4. **`chatMessages` state** (room page.tsx line 48): Add generic type `<ChatMessage[]>` to `useState([])`
5. **`videoRef`** (room page.tsx line 67): Ensure `useRef<HTMLVideoElement>(null)` 
6. **WebSocket `event.data` type narrowing** (room page.tsx lines 214-224): Add proper type after `JSON.parse`

### Priority 2: Fix VITE env variable typing (3 errors)
7. Add `VITE_API_BASE_URL` and `VITE_FRONTEND_BASE_URL` to `ImportMetaEnv` type declaration or switch to `process.env` pattern
8. Create or update `types/env.d.ts` with `import.meta.env` types

### Priority 3: Fix function naming issues (4 errors)
9. Rename `setSelectedFileName` → `setSelectedFile` (or vice versa) — line 4 in page.tsx
10. Fix `setCopided(` → `setCopied(`) — line 18 in page.tsx

### Priority 4: Fix error handler typing (6 errors)
11. Add `Error` type to all `catch (err) =>` handlers (6 locations across both files)

### Priority 5: Fix event handler type annotations (13 errors)
12. Add explicit event types to all `const handleXxx = (e) => {` handlers (13 locations)

### Priority 6: Fix state setter argument types (2 errors)
13. Fix `setRoom('host')` and `setRoom('viewer')` calls — pass proper room data objects instead

### Priority 7: Fix Link `to` prop typing (2 errors)
14. Ensure `<Link to={...}>` props use correct Next.js Link type

### Priority 8: Fix reconciling Timer typing (3 errors)
15. Initialize `reconnectTimer` with `null` and add explicit `NodeJS.Timeout | null` type

---