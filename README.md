# drm_eligibility

Web page that simulates DRM selection by service, cycle (July or December), year and number of officers.

Open the page, choose the officer list (.xlsx or .csv), then pick the service and cycle. The list is read in the browser and never uploaded.

- The list needs the columns S.No., NAME, DOB, BATCH and Service, in seniority order. `Input_Sheet` is used if the workbook has it.
- Selection rules and defaults are in `rules.js`.
- Tests: `node --test`

This repository is public. Do not commit officer data.
