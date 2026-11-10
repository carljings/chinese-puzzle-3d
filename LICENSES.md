# Third-party licences

## Small pineapple Luban lock geometry (PRODUCT-77 / `luban9`)

The nine-piece **小菠萝 / Small pineapple** voxel shapes and the published
disassembly keyframes used in `src/data/puzzles/luban9.json` come from
[Chinese Joinery (榫卯图志)](https://chinesejoinery.com/zh/luban-lock/pineapple-small/)
by Lan Mu.

**Quoted licence statements from the source site (retrieved 2026-11-09):**

- On the pineapple-small page (zh): 「九件各打一件。建议 8–10 mm/u，配合处留 0.2 mm 间隙。**许可 CC BY 4.0。**」
- On the pineapple-small page (en): 「Print one of each of the nine. Suggest 8–10 mm/u with about 0.2 mm clearance. **Licence CC BY 4.0.**」
- References list: 「**STL licence CC BY 4.0 (榫卯图志)**」
- CNC notes (zh): 「STL 文件以 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.zh-hans) 许可发布，使用时请注明出处“榫卯图志”。」
- CNC notes (en): 「The STL files are released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); please credit “Chinese Joinery”.」

This project **adapts/converts** that geometry into its voxel JSON format and
unit-step solution for the in-browser engine. Attribution is also shown in the
`#luban9` game UI.

Licence deed: https://creativecommons.org/licenses/by/4.0/


## Twelve-piece Altekruse Luban lock geometry (PRODUCT-83 / `luban12`)

The twelve identical **十二柱 / Altekruse (Coffin SOS)** voxel shapes used in
`src/data/puzzles/luban12.json` come from
[Chinese Joinery (榫卯图志)](https://chinesejoinery.com/zh/luban-lock/twelve-piece/)
by Lan Mu.

**Quoted licence statements from the source site (retrieved 2026-11-09):**

- On the twelve-piece page (zh): 「十二根同形：优先打印「单根 SOS」十二次。教学体素盒汤；建议 8–10 mm/u。**许可 CC BY 4.0。**」
- On the twelve-piece page (en): 「All twelve sticks are identical — prefer printing the single SOS stick twelve times. Teaching voxel box-soup; suggest 8–10 mm/u. **Licence CC BY 4.0.**」
- CNC notes (zh): 「STL 文件以 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.zh-hans) 许可发布，使用时请注明出处“榫卯图志”。」
- CNC notes (en): 「The STL files are released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); please credit “Chinese Joinery”.」

This project **adapts/converts** that published geometry into its voxel JSON
format. The unit-step disassembly sequence was found by a search on those voxels
(for the single-piece engine) and verified collision-free with reverse
reassembly; the page's validated first move is the classic mutual opposite
half-slide. Attribution is also shown in the `#luban12` game UI.

Licence deed: https://creativecommons.org/licenses/by/4.0/

## Wood textures

See `public/tex/SOURCES.md` (Poly Haven Cherry Veneer, CC0).
