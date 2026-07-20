import "server-only";

import { cache } from "react";

import { getConsumerLocale } from "@/lib/i18n/get-consumer-locale";
import type { AppLocale } from "@/lib/i18n/locales";
import {
  categoryLabelsRecord,
  toMenuBoardClientRows,
  type MenuBoardClientRow,
} from "@/lib/menus/menu-board-client-row";
import { collectCategories, listMenusForTenantBoard } from "@/lib/menus/queries";

/**
 * 메뉴 홈 layout(`MenuHomeEarlySsr`) + page 가 동일 `listMenusForTenantBoard` 캐시를 공유.
 * React `cache()` 는 queries.ts 에 적용돼 있으며, 여기서는 단일 진입점만 노출.
 */
export const getMenuHomeBoardList = listMenusForTenantBoard;

export type MenuHomeDeferredIslandProps =
  | { empty: true }
  | {
      empty: false;
      locale: AppLocale;
      items: MenuBoardClientRow[];
      categories: string[];
      categoryLabels: Record<string, string>;
    };

/** page client island — board 목록·가공을 요청당 1회로 묶음 */
export const getMenuHomeDeferredIslandProps = cache(async function getMenuHomeDeferredIslandProps(
  tenant: string,
  lang?: string,
): Promise<MenuHomeDeferredIslandProps> {
  const locale = await getConsumerLocale(lang);
  const result = await getMenuHomeBoardList(tenant);

  if (result.items.length === 0) {
    return { empty: true };
  }

  const categories = collectCategories(result.items);
  const items = toMenuBoardClientRows(result.items, locale);
  const categoryLabels = categoryLabelsRecord(result.items, categories, locale);

  return { empty: false, locale, items, categories, categoryLabels };
});
