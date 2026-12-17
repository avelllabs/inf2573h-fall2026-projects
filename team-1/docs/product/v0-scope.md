# V0 scope

Updated: October 9, 2026. Target milestone: **Monday, October 12, 2026, evening**, in **America/Toronto (UTC-04:00)**. The exact hour is not set. This is the requested scope and proposed delivery sequence, not a claim that the features are implemented or guaranteed by that date.

V0 connects fridge management, manual or reviewed receipt entry, recipe making, user authentication and persisted data. Inventory tracking is the scope: **prices, discount association, receipt totals and spend analytics are excluded**. The historical native OCR backlog is preserved at the [`archive/receipt-ocr` tag](https://github.com/junaidahmrana/inf2573-group-one/blob/archive/receipt-ocr/backlog.md); it is not part of the current scanner implementation.

## Fridge management

Each inventory item needs a stable `id`, `name`, `type`, `category`, `visual`, `dateAdded`, `quantity` with a supported unit, and an `expired` status. An inventory ID identifies a particular item entry, not a canonical food or recipe ingredient. Missing information stays unknown until supplied or reviewed.

| Feature | V0 acceptance |
| --- | --- |
| View fridge items | Show item name, visual, type/category, quantity/unit, date added and expired status. Unknown expiry information is visible. |
| Add | Create an item through manual entry or a confirmed receipt candidate with a stable ID and date added. |
| Edit | Change quantity, name and visual; retain the same item ID. |
| Delete | Remove the selected item and reflect the change in the fridge list and persisted data. |
| Categories | Provide item categories and assign/display them consistently. The initial category list and distinction between type and category need agreement. |

**Expiry decision remains open:** agree whether V0 records an optional user-entered `expiryDate`, an explicit user-set expired status, or both; define its source and how a known date affects the status. Do not infer expiry or shelf life from receipt text. Unknown expiry must not be presented as “not expired,” and the app makes no food-safety guarantee. Expiry notifications and shelf-life prediction are not requirements added by this scope.

## Adding items

- **Manual adding:** enter a name, supported quantity/unit, visual, type/category and any agreed expiry information, then save. Manual entry remains available when scanning fails or a receipt is unavailable.
- **Scanning (Gemini):** select or capture a receipt or a photo of groceries, send it to Gemini through the `haul` Edge Function, then show editable purchase candidates with item evidence and uncertainty. Allow corrections and exclusions before explicit confirmation adds accepted items to inventory. Preserve unknown quantities instead of guessing. Separate non-purchase rows from purchase candidates; food/nonfood decisions and unresolved identities need review before entering food inventory. No price fields or monetary evidence appear in item output.

On-device PaddleOCR and the Jev receipt review were removed on 2026-10-15; every scan now goes to Gemini (photos are not stored, 10 scans per person per day). The earlier native OCR work is preserved at the [`archive/receipt-ocr` tag](https://github.com/junaidahmrana/inf2573-group-one/tree/archive/receipt-ocr) and in main history before that date.

## Recipe making

V0 needs a recipe object with:

| Field | Meaning |
| --- | --- |
| `id` | Stable recipe identity. |
| `instructions` | Text instruction object, with plain text or ordered structured steps; the representation remains a design decision. |
| `ingredients` | Ingredient list with names and supported quantities/units when known. |
| `portions` | Recipe serving/portion count. |
| `fridgeItemsUsed` | References to the inventory item IDs the recipe uses, with any supported planned quantities; no automatic inventory deduction. |

Acceptance: open a recipe, read its instructions, ingredients and portions, and identify which fridge entries it uses. Missing ingredients and uncertain matches remain visible. References do not silently mark items consumed or change their quantities.

**Recipe API decision remains open: build an API or integrate an existing one?** A minimal internal recipe-service boundary is a proposed way to keep the recipe object consistent while that decision is made; no provider is selected. Decide how recipe content is obtained and validate any provider's licensing, availability and response shape before integration. A local recipe fixture can support development, but it does not establish a working external API.

## Users, database and other APIs

| Area | V0 scope and acceptance | Open decisions |
| --- | --- | --- |
| Users/auth | Authenticate a user and associate their fridge data with their identity. Demonstrate that a user cannot read or modify another user's data. | Provider, sign-in flow, session handling and access rules. |
| Persisted database | Save item additions, edits and deletions; restore the user's fridge after reopening. Keep stable IDs and recipe references consistent. | Provider, schema, ownership/access model, migration and deletion behavior. |
| Necessary APIs | Define the inventory, receipt-processing and recipe boundaries required for the V0 flow, with typed errors and visible retry/manual paths. | Which boundaries run locally or remotely, deployment ownership, authentication and secret configuration. |

These are implementation requirements. This documentation change creates no accounts, credentials, services, dependencies or deployment. Auth/database design is a prerequisite for a persisted user-owned demo, not an implied provider choice.

## Proposed sequence to Monday evening

The following is a planning proposal. It assigns no owners and does not guarantee completion.

| Date | Proposed focus and checkpoint |
| --- | --- |
| Friday, October 9 | Agree the item/category/expiry contracts, auth/database approach and recipe API approach. Identify the app integration path and unresolved blockers. |
| Saturday, October 10 | Connect authenticated persisted fridge management and manual entry. Verify add, edit, delete, reopen and data isolation. |
| Sunday, October 11 | Connect OCR review to explicit inventory confirmation and connect the recipe object/service to fridge references. Keep manual entry and clear error handling available. |
| Monday, October 12 | Test the complete flow, record incomplete scope and risks, and prepare the evening demo. Avoid presenting a fixture, partial integration or simulator observation as a delivered feature or acceptance benchmark. |

The short timeline depends on an agreed app baseline, working auth/database access, completed receipt-row filtering and an inventory handoff, available recipe content, and integration/testing time. If a dependency cannot be completed, record the gap and the demo's actual behavior; a fallback does not silently remove the requested feature from V0.

## Demo acceptance path

1. Sign in and reopen the user's persisted fridge.
2. Add an item manually, edit its quantity/name/visual, view its type/category/date/expiry status, then verify persistence after reopening.
3. Scan a receipt, review and correct/exclude candidates, and explicitly confirm accepted items into inventory. Demonstrate failure/uncertainty handling and manual entry.
4. Open a recipe showing instructions, ingredients, portions and the fridge-item entries it uses. Verify that opening the recipe does not deduct inventory.
5. Delete an item and verify persistence, access isolation, and understandable handling of a recipe reference to a missing item.

Record what passes, fails or remains unverified by the Monday evening milestone. This scope supersedes older V0/MVP exclusions where they conflict, including the earlier deferral of recipes in the historical meeting notes. Shopping lists, meal plans, nutrition features and automatic inventory deduction are outside this requested V0.
