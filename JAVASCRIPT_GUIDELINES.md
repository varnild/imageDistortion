# JavaScript development guidelines

Apply these guidelines when creating or changing JavaScript applications. Follow the user's instructions and the project's existing conventions first. Use judgment: keep simple tasks simple, and explain meaningful tradeoffs.

## Understand before changing

- Read the relevant code and identify how the feature is used before editing it. Preserve existing behavior unless a change is requested or needed to fix the issue.
- Look beyond the immediate line for related state, cleanup, error handling, and interactions with other features.
- Prefer clear, focused changes. Avoid adding dependencies or abstractions without a practical reason.

## Dependencies and resource lifecycle

- Decide deliberately when to load a dependency: at startup, in the background, or on first use. Consider startup speed, expected use, network access, and offline requirements.
- Reuse expensive initialized resources such as machine-learning models, detectors, workers, database connections, and audio contexts. Avoid recreating them for every action unless required.
- When initialization is asynchronous, share the in-flight promise so simultaneous requests do not initialize the same resource twice. Clear failed initialization state so a retry is possible.
- Release resources when they are no longer needed. Remove event listeners, stop workers or streams, revoke object URLs, and dispose of library objects where applicable.
- Pin external dependency versions. Do not assume network access or browser caching; communicate loading and failure states. Use local assets when the project requires offline operation.

## State and interactions

- Keep a clear source of truth. Reset or update related state when loading new data, changing modes, undoing, or changing resolution.
- Account for repeated clicks, overlapping asynchronous operations, cancellation, and stale results. Disable controls when appropriate and ensure errors do not leave the interface stuck.
- Validate inputs and handle empty, malformed, unusually small, and large data where relevant. Avoid silently losing user work.
- Keep UI behavior, application state, and processing logic reasonably separate as complexity grows. Prefer small named functions and readable code over clever shortcuts.

## Performance and usability

- Avoid unnecessary work in frequent events such as pointer movement, scrolling, and resizing. Measure or reason about expensive loops, allocations, rendering, and memory use, especially for large inputs.
- Keep the interface responsive during long operations; show useful progress or status and allow recovery from failures. Use workers or chunked work when justified.
- Use accessible labels, keyboard interaction, and visible focus where applicable. Give controls and status messages clear, user-facing names.
- Consider browser support, security, and privacy relevant to the task. Do not claim data stays local without checking the actual data flow.

## Verify and communicate

- Check syntax and run the project's relevant tests or checks. For interactive features, exercise the real user flow when a suitable environment is available, including repeated use and an error or edge case relevant to the change.
- Test state transitions that matter: for example, edit, undo, redo, change quality, load another image, and export when modifying an image editor.
- If a check cannot be run, say so. Do not describe code as tested or working based only on inspection.
- Report what changed, how it was checked, and any material limitations. Do not claim completion beyond the evidence.
