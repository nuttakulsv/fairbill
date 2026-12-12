# Contributing

Open an issue describing the problem or proposed change before starting a large change.
Include a small request example and the expected result. Remove personal names and private details.

Use Node 24 or later. Run `npm ci`, `npm run typecheck`, and `npm test -- --maxWorkers=4`.
Keep runtime dependencies limited to Hono. Use integer minor units for money.
Add tests for rounding, invalid input, and conservation of totals when changing calculations.
Update the endpoint documentation, OpenAPI schemas, and changelog when behavior changes.

Contributions are licensed under the MIT License.
