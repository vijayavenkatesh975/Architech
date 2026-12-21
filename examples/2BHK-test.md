# East Garden · Independent 2BHK house

In the project name menu, choose **Try a 2BHK house · unfurnished**. Alternatively, use **Import JSON** with [East-Garden-2BHK.json](East-Garden-2BHK.json). Save a copy before experimenting if you want to keep a starting point.

| Setting | Test input |
| --- | --- |
| Building | Independent house · ground floor · 2 BHK |
| Plot width × length | 50 × 40 ft, 2,000 sq ft |
| Uniform setback | 5 ft on each side |
| Building width × length | 40 × 30 ft, 1,200 sq ft |
| House, entrance sector and road | East |
| Bedrooms | Master bedroom and Bedroom 2 |
| Bathrooms | En suite and common bathroom |
| Other rooms | Living, dining, kitchen, pooja and balcony |
| Walls, doors, windows | 140 mm, 850 mm and 1,500 mm nominal |
| Vastu | No preferences selected |

The rooms below span wall centrelines, rounded to two decimal feet. The application stores the dimensions in integer millimetres.

| Room | Width in ft | Length in ft |
| --- | ---: | ---: |
| Master bedroom | 10.79 | 15.79 |
| En suite | 4.78 | 15.79 |
| Bedroom 2 | 15.56 | 14.21 |
| Dining | 14.01 | 12.63 |
| Living room | 14.01 | 17.37 |
| Kitchen | 10.43 | 11.70 |
| Bathroom | 10.43 | 6.95 |
| Pooja | 10.43 | 5.25 |
| Balcony | 10.43 | 6.10 |

## Walkthrough

1. **Manual furnishing.** Choose Interior, search for Queen and click Queen bed. Auto chooses a bedroom. Drag an ottoman tile into a clear area. Click it to resize, rotate, tint or delete it. Drag it through the outside wall and release. It returns to its last valid position.
2. **Automatic furnishing.** Choose Regenerate interiors and approve replacement. The original layout fits 29 objects. Undo to return to your manual furniture.
3. **Walls and rooms.** In Blueprint, select the master bedroom and adjust its right handle. Watch its area and width. Change its width to 11 ft in the inspector, press Enter, then lock it. Moving that shared partition should now be rejected. Unlock it or use Undo.
4. **Openings.** Select an exterior window and move it along its wall. Pull an endpoint to resize it. Try crossing a junction. The validated plan should remain intact.
5. **Preferences.** Open Compass & Vastu, choose Kitchen, select Southeast and save the preference. This alone leaves the kitchen in place. The Move room button is a separate request. It may reject incompatible dimensions.
6. **Gemini.** With the server key configured, select a horizontal window and ask “Slide this window 10 cm to the right.” Expect a 100 mm change to the opening offset if there is clearance. Deselect it and ask “Move the door.” Expect a question about which door to move.
7. **Persistence.** Switch themes, save, reload and reopen the project. Verify the same geometry and furniture positions in both views. Export the JSON and import it as another editable project.

Test assumptions are for a classroom demo. The stated setback is an example input. Designs require professional review before construction.
