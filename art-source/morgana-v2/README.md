# 堕落天使 V2 全套一致修订

- 同一新设定稿生成普通 combat/walk/skills，与 R 展翼期间的 extra-r-combat/extra-r-skills/extra-r-walk，共六份4×4 RGBA源图（下、右、上、左），96张独立关键帧。深紫黑羽、长发、裙摆、靴子及银紫护甲颜色一致，低步态。Q上下双掌前推；W手掌向地面；E双手护体；R展翼。
- 原 R 期间普攻/其他技能回退普通无翼帧会造成形态突然闪回，24列 manifest 的 empoweredPoses 覆盖所有正常战斗状态，展翼时 AA/Q/W/E 始终保持完整翅膀。
- 公共构建器在保存前调用 `morgana_hand_registration.align_morgana_palms(atlas)`，仅平移同源垂直出手帧，使两掌中心注册在角色中心轴，不裁剪翼。
