import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardPaste,
  Coffee,
  GripVertical,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Star,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  MenuViewModeSwitcher,
  readMenuViewMode,
  saveMenuViewMode,
  type MenuViewMode,
} from "@/components/MenuViewControls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { menuImages } from "@/lib/menu-images";
import {
  CUP_SIZE_OPTIONS,
  CUSTOM_OPTION_GROUP_PRESETS,
  SWEETNESS_OPTIONS,
  defaultDrinkOptionsForItem,
  getMenuItemDisplayInfo,
  instantiateCustomGroupPreset,
  isDrinkMenuItem,
  resolveDrinkOptions,
  summarizeDrinkOptionsForStaff,
  type SweetnessOption,
} from "@/lib/menu-metadata";
import {
  DEFAULT_HOME_CONTENT,
  MENU_BADGE_PRESETS,
  defaultBottleSizesForPrice,
  extractedVolumeMl,
  foodCostShare,
  formatBottleDisplayLabel,
  formatRecipeVolumeBreakdown,
  isBuiltInCategory,
  itemCost,
  itemMatchesCategory,
  money,
  recipeVolumeSummary,
  resolveItemCategories,
  resolveItemDescription,
  resolveMenuCategories,
  resolveMenuImage,
  resolveMenuItemBadge,
  sortMenuItemsByOrder,
  sortMenuItemsForCategory,
  suggestedPrice,
  unitCost,
  type BottleSizeOption,
  type CafeSnapshot,
  type Category,
  type CustomOptionGroup,
  type DrinkOptionsConfig,
  type HomeContentSettings,
  type Ingredient,
  type MenuItem,
  type RecipeLine,
} from "@/lib/shop";

import { PasteRecipeDialog, type PasteRecipeApplyPayload } from "./PasteRecipeDialog";
import { compressMenuPhoto } from "./photo-upload";

interface MenuTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onSaveItem: (item: MenuItem) => void;
  onDeleteItem: (item: MenuItem) => void;
  onCreateIngredient?: ((ing: Ingredient) => Promise<void>) | undefined;
  onSaveMenuBadge?: (itemId: string, badge: string | null) => void;
  onSaveItemOrder?:
    ((itemOrder: string[], categoryItemOrder?: Record<string, string[]>) => void) | undefined;
  onSaveCategories?: (
    customCategories: string[],
    itemCategories: Record<string, string>,
    itemCategoryLists: Record<string, string[]>,
    meta?: { categoryOrder?: string[]; hiddenCategories?: string[] },
  ) => void;
}

function cloneItemForDraft(
  item: MenuItem,
  homeContent?: Partial<HomeContentSettings> | null,
): MenuItem {
  const clonedGroups = item.drinkOptions?.customGroups?.map((g) => ({
    ...g,
    options: g.options.map((o) => ({ ...o })),
  }));
  return {
    ...item,
    categories: resolveItemCategories(item, homeContent),
    description: resolveItemDescription(item, homeContent) ?? "",
    recipe: item.recipe.map((r) => ({ ...r })),
    drinkOptions: isDrinkMenuItem(item)
      ? {
          ...resolveDrinkOptions(item),
          ...(clonedGroups && clonedGroups.length > 0 ? { customGroups: clonedGroups } : {}),
        }
      : clonedGroups && clonedGroups.length > 0
        ? {
            temperatureEnabled: false,
            hotAvailable: false,
            icedAvailable: false,
            cupSizeEnabled: false,
            regularSizeAvailable: false,
            largeSizeAvailable: false,
            sweetnessEnabled: false,
            sweetnessLevels: [],
            customGroups: clonedGroups,
          }
        : undefined,
  };
}

export function MenuTab({
  cafe,
  busy,
  onSaveItem,
  onDeleteItem,
  onCreateIngredient,
  onSaveMenuBadge,
  onSaveItemOrder,
  onSaveCategories,
}: MenuTabProps) {
  const homeContent = useMemo<HomeContentSettings>(
    () => ({
      ...DEFAULT_HOME_CONTENT,
      ...(cafe.settings.homeContent ?? {}),
    }),
    [cafe.settings.homeContent],
  );
  const [optimisticOrder, setOptimisticOrder] = useState<string[] | null>(null);
  const [optimisticCategoryOrder, setOptimisticCategoryOrder] = useState<Record<
    string,
    string[]
  > | null>(null);
  const [draggingItem, setDraggingItem] = useState<{ cat: string; id: string } | null>(null);
  const [dragOverItem, setDragOverItem] = useState<{ cat: string; id: string } | null>(null);
  const [draggingCategory, setDraggingCategory] = useState<string | null>(null);
  const [dragOverCategory, setDragOverCategory] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticOrder(null);
    setOptimisticCategoryOrder(null);
  }, [cafe.settings.homeContent?.itemOrder, cafe.settings.homeContent?.categoryItemOrder]);

  const effectiveOrder = optimisticOrder ?? homeContent.itemOrder;
  const effectiveCategoryOrder = optimisticCategoryOrder ?? homeContent.categoryItemOrder;
  const effectiveHomeContent = useMemo<HomeContentSettings>(
    () => ({
      ...homeContent,
      ...(effectiveOrder ? { itemOrder: effectiveOrder } : {}),
      ...(effectiveCategoryOrder ? { categoryItemOrder: effectiveCategoryOrder } : {}),
    }),
    [effectiveCategoryOrder, effectiveOrder, homeContent],
  );

  const allCategories = resolveMenuCategories(homeContent, cafe.items);
  const sorted = useMemo(
    () => sortMenuItemsByOrder(cafe.items, effectiveHomeContent),
    [cafe.items, effectiveHomeContent],
  );
  const fallbackFeaturedId = cafe.settings.featuredBanner?.itemId || "spanish-latte";

  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<MenuViewMode>(() =>
    readMenuViewMode("roxpresso_staff_menu_view", "list"),
  );
  const [editing, setEditing] = useState<MenuItem | null>(() =>
    sorted[0] ? cloneItemForDraft(sorted[0], homeContent) : null,
  );
  const [isNew, setIsNew] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [badgeDraft, setBadgeDraft] = useState("");
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null);
  const [renameCategoryDraft, setRenameCategoryDraft] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteDefaultMode, setPasteDefaultMode] = useState<"new" | "update">("new");

  useEffect(() => {
    if (!editing || isNew) {
      setBadgeDraft("");
      return;
    }
    setBadgeDraft(resolveMenuItemBadge(homeContent, editing.id, fallbackFeaturedId) ?? "");
    // Only re-sync draft text when switching items or saved badges change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id, isNew, cafe.settings.homeContent?.menuBadges]);

  function handleViewModeChange(next: MenuViewMode) {
    setViewMode(next);
    saveMenuViewMode("roxpresso_staff_menu_view", next);
  }
  const fileRef = useRef<HTMLInputElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);

  // Keep selected item synced if the underlying list changes (e.g. after deleting an item)
  useEffect(() => {
    if (isNew) return;
    if (!editing && sorted[0]) {
      setEditing(cloneItemForDraft(sorted[0], homeContent));
      return;
    }
    if (editing && !cafe.items.some((i) => i.id === editing.id)) {
      setEditing(sorted[0] ? cloneItemForDraft(sorted[0], homeContent) : null);
    }
  }, [cafe.items, editing, homeContent, isNew, sorted]);

  const query = search.trim().toLowerCase();
  const filtered = query
    ? sorted.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          resolveItemCategories(item, homeContent).some((c) => c.toLowerCase().includes(query)),
      )
    : sorted;

  function openNew() {
    setIsNew(true);
    const id = `item-${Date.now().toString(36)}`;
    const defaultCategory = allCategories[0] ?? "Coffee";
    setEditing({
      id,
      name: "",
      category: defaultCategory,
      categories: [defaultCategory],
      price: 120,
      recipe: [],
      online: true,
      drinkOptions: defaultDrinkOptionsForItem({ id, name: "", category: defaultCategory }),
    });
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      inspectorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function openEdit(item: MenuItem) {
    setIsNew(false);
    setEditing(cloneItemForDraft(item, homeContent));
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      inspectorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function openPasteRecipe(defaultMode: "new" | "update") {
    setPasteDefaultMode(defaultMode);
    setPasteOpen(true);
  }

  function handleApplyPastedRecipe(payload: PasteRecipeApplyPayload) {
    if (payload.mode === "new") {
      setIsNew(true);
      const id = `item-${Date.now().toString(36)}`;
      setEditing({
        id,
        name: payload.name,
        category: payload.category,
        categories: [payload.category],
        price: payload.price ?? 120,
        recipe: payload.recipe,
        online: true,
        drinkOptions: defaultDrinkOptionsForItem({
          id,
          name: payload.name,
          category: payload.category,
        }),
      });
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        inspectorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      const createdNote =
        payload.createdCount > 0
          ? ` (${payload.createdCount} new ingredient${payload.createdCount === 1 ? "" : "s"} added to stock)`
          : "";
      toast.success(
        `Extracted "${payload.name}" with ${payload.recipe.length} ingredient${payload.recipe.length === 1 ? "" : "s"}${createdNote}. Review price and click Save.`,
      );
      return;
    }

    setEditing((cur) => (cur ? { ...cur, recipe: payload.recipe } : cur));
    const createdNote =
      payload.createdCount > 0 ? ` (${payload.createdCount} new added to stock)` : "";
    toast.success(
      `Applied ${payload.recipe.length} ingredient${payload.recipe.length === 1 ? "" : "s"}${createdNote}. Click Save to keep changes.`,
    );
  }

  function toggleExtraCategory(cat: string) {
    setEditing((cur) => {
      if (!cur) return cur;
      const currentList = resolveItemCategories(cur, homeContent);
      const isPrimary = cur.category.toLowerCase() === cat.toLowerCase();
      if (isPrimary) return cur;
      const exists = currentList.some((c) => c.toLowerCase() === cat.toLowerCase());
      const nextList = exists
        ? currentList.filter((c) => c.toLowerCase() !== cat.toLowerCase())
        : [...currentList, cat];
      return { ...cur, categories: nextList };
    });
  }

  function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!onSaveCategories) return;
    const clean = newCategoryName.trim().slice(0, 32);
    if (!clean) {
      toast.error("Enter a category name.");
      return;
    }
    const cleanLower = clean.toLowerCase();
    if (allCategories.some((c) => c.toLowerCase() === cleanLower)) {
      toast.error(`"${clean}" already exists.`);
      return;
    }
    const nextHidden = (homeContent.hiddenCategories ?? []).filter(
      (c) => c.toLowerCase() !== cleanLower,
    );
    const nextCustom = isBuiltInCategory(clean)
      ? [...(homeContent.customCategories ?? [])]
      : [...(homeContent.customCategories ?? []), clean];
    const nextOrder = [...allCategories, clean];
    onSaveCategories(
      nextCustom,
      { ...(homeContent.itemCategories ?? {}) },
      { ...(homeContent.itemCategoryLists ?? {}) },
      { categoryOrder: nextOrder, hiddenCategories: nextHidden },
    );
    setNewCategoryName("");
    toast.success(`Added category "${clean}".`);
  }

  function startRenameCategory(cat: string) {
    setRenamingCategory(cat);
    setRenameCategoryDraft(cat);
  }

  function handleRenameCategory(oldName: string) {
    if (!onSaveCategories) return;
    const clean = renameCategoryDraft.trim().slice(0, 32);
    if (!clean) {
      toast.error("Enter a category name.");
      return;
    }
    const oldLower = oldName.toLowerCase();
    const cleanLower = clean.toLowerCase();
    if (oldName === clean) {
      setRenamingCategory(null);
      setRenameCategoryDraft("");
      return;
    }
    const collides = allCategories.some(
      (c) => c.toLowerCase() !== oldLower && c.toLowerCase() === cleanLower,
    );
    if (collides) {
      toast.error(`"${clean}" already exists.`);
      return;
    }

    const nextOrder = allCategories.map((c) => (c.toLowerCase() === oldLower ? clean : c));
    const nextHidden = (homeContent.hiddenCategories ?? []).filter(
      (c) => c.toLowerCase() !== cleanLower,
    );
    if (
      isBuiltInCategory(oldName) &&
      oldLower !== cleanLower &&
      !nextHidden.some((c) => c.toLowerCase() === oldLower)
    ) {
      nextHidden.push(oldName);
    }

    const nextCustom = (homeContent.customCategories ?? []).filter(
      (c) => c.toLowerCase() !== oldLower && c.toLowerCase() !== cleanLower,
    );
    if (!isBuiltInCategory(clean)) {
      nextCustom.push(clean);
    }

    const nextItemCategories: Record<string, string> = { ...(homeContent.itemCategories ?? {}) };
    for (const item of cafe.items) {
      if (item.category.toLowerCase() === oldLower) {
        nextItemCategories[item.id] = clean;
      }
    }
    for (const [id, cat] of Object.entries(nextItemCategories)) {
      if (cat.toLowerCase() === oldLower) {
        nextItemCategories[id] = clean;
      }
    }

    const nextItemCategoryLists: Record<string, string[]> = {};
    for (const [id, list] of Object.entries(homeContent.itemCategoryLists ?? {})) {
      const mapped = resolveItemCategories({
        category: nextItemCategories[id] ?? list[0] ?? clean,
        categories: list.map((c) => (c.toLowerCase() === oldLower ? clean : c)),
      });
      if (mapped.length > 1) {
        nextItemCategoryLists[id] = mapped;
      }
    }

    onSaveCategories(nextCustom, nextItemCategories, nextItemCategoryLists, {
      categoryOrder: nextOrder,
      hiddenCategories: nextHidden,
    });
    setEditing((cur) => {
      if (!cur) return cur;
      const nextPrimary = cur.category.toLowerCase() === oldLower ? clean : cur.category;
      const nextList = resolveItemCategories(
        {
          category: nextPrimary,
          categories: (cur.categories ?? []).map((c) => (c.toLowerCase() === oldLower ? clean : c)),
        },
        null,
      );
      return { ...cur, category: nextPrimary, categories: nextList };
    });
    setRenamingCategory(null);
    setRenameCategoryDraft("");
    toast.success(`Renamed "${oldName}" to "${clean}".`);
  }

  function handleMoveCategory(cat: string, direction: "up" | "down") {
    if (!onSaveCategories) return;
    const idx = allCategories.findIndex((c) => c.toLowerCase() === cat.toLowerCase());
    if (idx < 0) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= allCategories.length) return;
    const nextOrder = [...allCategories];
    const [moved] = nextOrder.splice(idx, 1);
    if (!moved) return;
    nextOrder.splice(targetIdx, 0, moved);
    onSaveCategories(
      [...(homeContent.customCategories ?? [])],
      { ...(homeContent.itemCategories ?? {}) },
      { ...(homeContent.itemCategoryLists ?? {}) },
      {
        categoryOrder: nextOrder,
        hiddenCategories: [...(homeContent.hiddenCategories ?? [])],
      },
    );
  }

  function handleDropCategory(fromCat: string, toCat: string) {
    if (!onSaveCategories || fromCat === toCat) return;
    const fromIdx = allCategories.indexOf(fromCat);
    const toIdx = allCategories.indexOf(toCat);
    if (fromIdx < 0 || toIdx < 0) return;
    const nextOrder = [...allCategories];
    const [moved] = nextOrder.splice(fromIdx, 1);
    if (!moved) return;
    nextOrder.splice(toIdx, 0, moved);
    onSaveCategories(
      [...(homeContent.customCategories ?? [])],
      { ...(homeContent.itemCategories ?? {}) },
      { ...(homeContent.itemCategoryLists ?? {}) },
      {
        categoryOrder: nextOrder,
        hiddenCategories: [...(homeContent.hiddenCategories ?? [])],
      },
    );
    toast.success(`Moved "${moved}" category.`);
  }

  function commitItemOrder(
    nextOrder: string[],
    nextCategoryOrder?: Record<string, string[]>,
    message?: string,
  ) {
    setOptimisticOrder(nextOrder);
    if (nextCategoryOrder !== undefined) {
      setOptimisticCategoryOrder(nextCategoryOrder);
    }
    onSaveItemOrder?.(nextOrder, nextCategoryOrder);
    if (message) toast.success(message);
  }

  function handleDropItem(cat: string, fromId: string, toId: string) {
    if (!onSaveItemOrder || fromId === toId) return;
    const catKey = cat.trim().toLowerCase();
    const currentCatIds = sortMenuItemsForCategory(
      cafe.items.filter((item) => itemMatchesCategory(item, cat, effectiveHomeContent)),
      cat,
      effectiveHomeContent,
    ).map((i) => i.id);
    const fromIdx = currentCatIds.indexOf(fromId);
    const toIdx = currentCatIds.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0) return;

    const nextCatIds = [...currentCatIds];
    const [moved] = nextCatIds.splice(fromIdx, 1);
    if (!moved) return;
    nextCatIds.splice(toIdx, 0, moved);

    const nextCategoryOrder: Record<string, string[]> = {
      ...(effectiveCategoryOrder ?? {}),
      [catKey]: nextCatIds,
    };
    const baseGlobalOrder = sortMenuItemsByOrder(cafe.items, effectiveHomeContent).map((i) => i.id);
    const movedItem = cafe.items.find((i) => i.id === moved);
    commitItemOrder(
      baseGlobalOrder,
      nextCategoryOrder,
      movedItem ? `Updated placement for "${movedItem.name}" in ${cat}.` : "Menu order updated.",
    );
  }

  function handleQuickSort(mode: "az" | "za" | "price-asc" | "price-desc" | "online-first") {
    if (!onSaveItemOrder) return;
    const copy = [...cafe.items];
    copy.sort((a, b) => {
      if (mode === "az") return a.name.localeCompare(b.name);
      if (mode === "za") return b.name.localeCompare(a.name);
      if (mode === "price-asc") return a.price - b.price || a.name.localeCompare(b.name);
      if (mode === "price-desc") return b.price - a.price || a.name.localeCompare(b.name);
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    const labels: Record<typeof mode, string> = {
      az: "Sorted menu A → Z.",
      za: "Sorted menu Z → A.",
      "price-asc": "Sorted menu by price (low to high).",
      "price-desc": "Sorted menu by price (high to low).",
      "online-first": "Sorted available items first.",
    };
    commitItemOrder(
      copy.map((i) => i.id),
      {},
      labels[mode],
    );
  }

  function handleRemoveCategory(catToRemove: string) {
    if (!onSaveCategories) return;
    if (allCategories.length <= 1) {
      toast.error("Keep at least one category on your menu.");
      return;
    }
    const targetLower = catToRemove.toLowerCase();
    const nextOrder = allCategories.filter((c) => c.toLowerCase() !== targetLower);
    const fallbackCategory = nextOrder[0] ?? "Coffee";
    const nextCustom = (homeContent.customCategories ?? []).filter(
      (c) => c.toLowerCase() !== targetLower,
    );
    const nextHidden = [...(homeContent.hiddenCategories ?? [])];
    if (
      isBuiltInCategory(catToRemove) &&
      !nextHidden.some((c) => c.toLowerCase() === targetLower)
    ) {
      nextHidden.push(catToRemove);
    }
    const nextItemCategories: Record<string, string> = { ...(homeContent.itemCategories ?? {}) };
    const nextItemCategoryLists: Record<string, string[]> = {};
    for (const [id, list] of Object.entries(homeContent.itemCategoryLists ?? {})) {
      const cleaned = list.filter((c) => c.toLowerCase() !== targetLower);
      if (cleaned.length > 1) {
        nextItemCategoryLists[id] = cleaned;
      }
    }
    let movedCount = 0;
    for (const item of cafe.items) {
      if (item.category.toLowerCase() === targetLower) {
        if (isBuiltInCategory(fallbackCategory) && nextHidden.length === 0) {
          delete nextItemCategories[item.id];
        } else {
          nextItemCategories[item.id] = fallbackCategory;
        }
        movedCount += 1;
      }
    }
    onSaveCategories(nextCustom, nextItemCategories, nextItemCategoryLists, {
      categoryOrder: nextOrder,
      hiddenCategories: nextHidden,
    });
    if (renamingCategory?.toLowerCase() === targetLower) {
      setRenamingCategory(null);
      setRenameCategoryDraft("");
    }
    setEditing((cur) => {
      if (!cur) return cur;
      const nextPrimary =
        cur.category.toLowerCase() === targetLower ? fallbackCategory : cur.category;
      const nextList = resolveItemCategories(
        {
          category: nextPrimary,
          categories: (cur.categories ?? []).filter((c) => c.toLowerCase() !== targetLower),
        },
        null,
      );
      return { ...cur, category: nextPrimary, categories: nextList };
    });
    toast.success(
      movedCount > 0
        ? `Removed "${catToRemove}" and moved ${movedCount} ${movedCount === 1 ? "item" : "items"} to ${fallbackCategory}.`
        : `Removed category "${catToRemove}".`,
    );
  }

  function patchDrinkOptions(updater: (cur: DrinkOptionsConfig) => DrinkOptionsConfig) {
    setEditing((cur) => {
      if (!cur || !isDrinkMenuItem(cur)) return cur;
      const base = resolveDrinkOptions(cur);
      return {
        ...cur,
        drinkOptions: updater(base),
      };
    });
  }

  function patchCustomGroups(updater: (cur: CustomOptionGroup[]) => CustomOptionGroup[]) {
    setEditing((cur) => {
      if (!cur) return cur;
      const base: DrinkOptionsConfig = isDrinkMenuItem(cur)
        ? resolveDrinkOptions(cur)
        : (cur.drinkOptions ?? {
            temperatureEnabled: false,
            hotAvailable: false,
            icedAvailable: false,
            cupSizeEnabled: false,
            regularSizeAvailable: false,
            largeSizeAvailable: false,
            sweetnessEnabled: false,
            sweetnessLevels: [],
          });
      const currentGroups = base.customGroups ?? [];
      const nextGroups = updater(currentGroups);
      return {
        ...cur,
        drinkOptions: {
          ...base,
          customGroups: nextGroups,
        },
      };
    });
  }

  function addCustomGroup(preset?: (typeof CUSTOM_OPTION_GROUP_PRESETS)[number]) {
    patchCustomGroups((cur) => {
      if (cur.length >= 12) {
        toast.error("Maximum 12 custom option groups per item.");
        return cur;
      }
      if (preset) {
        if (cur.some((g) => g.name.trim().toLowerCase() === preset.name.toLowerCase())) {
          toast.error(`"${preset.name}" is already added.`);
          return cur;
        }
        return [...cur, instantiateCustomGroupPreset(preset)];
      }
      const stamp = Date.now().toString(36);
      return [
        ...cur,
        {
          id: `group-${stamp}`,
          name: "",
          multiSelect: false,
          options: [{ id: `opt-${stamp}`, label: "", price: 0 }],
        },
      ];
    });
  }

  function removeCustomGroup(groupId: string) {
    patchCustomGroups((cur) => cur.filter((g) => g.id !== groupId));
  }

  function updateCustomGroup(
    groupId: string,
    patch: Partial<Pick<CustomOptionGroup, "name" | "multiSelect">>,
  ) {
    patchCustomGroups((cur) => cur.map((g) => (g.id === groupId ? { ...g, ...patch } : g)));
  }

  function addCustomChoice(groupId: string) {
    patchCustomGroups((cur) =>
      cur.map((g) => {
        if (g.id !== groupId) return g;
        if (g.options.length >= 20) return g;
        const stamp = `${Date.now().toString(36)}-${g.options.length + 1}`;
        return {
          ...g,
          options: [...g.options, { id: `opt-${stamp}`, label: "", price: 0 }],
        };
      }),
    );
  }

  function updateCustomChoice(
    groupId: string,
    optionId: string,
    patch: Partial<{ label: string; price: number }>,
  ) {
    patchCustomGroups((cur) =>
      cur.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              options: g.options.map((o) => (o.id === optionId ? { ...o, ...patch } : o)),
            },
      ),
    );
  }

  function removeCustomChoice(groupId: string, optionId: string) {
    patchCustomGroups((cur) =>
      cur.map((g) =>
        g.id !== groupId ? g : { ...g, options: g.options.filter((o) => o.id !== optionId) },
      ),
    );
  }

  function toggleTemperatureAvailability(which: "hot" | "iced" | "bottle") {
    patchDrinkOptions((opts) => {
      const curBottle = opts.bottleAvailable !== false;
      const nextHot = which === "hot" ? !opts.hotAvailable : opts.hotAvailable;
      const nextIced = which === "iced" ? !opts.icedAvailable : opts.icedAvailable;
      const nextBottle = which === "bottle" ? !curBottle : curBottle;
      if (!nextHot && !nextIced && !nextBottle) {
        toast.info("Keep at least one serving type available, or turn Serving Type off.");
        return opts;
      }
      if (which === "bottle") {
        return { ...opts, bottleAvailable: nextBottle };
      }
      return { ...opts, hotAvailable: nextHot, icedAvailable: nextIced };
    });
  }

  function updateBottleSizes(updater: (list: BottleSizeOption[]) => BottleSizeOption[]) {
    if (!editing) return;
    const basePrice = editing.price;
    patchDrinkOptions((opts) => {
      const current =
        opts.bottleSizes && opts.bottleSizes.length > 0
          ? opts.bottleSizes.map((b) => ({ ...b }))
          : defaultBottleSizesForPrice(basePrice);
      const next = updater(current);
      return {
        ...opts,
        bottleAvailable: true,
        bottleSizes: next,
      };
    });
  }

  function addBottleSize(presetMl?: number) {
    if (!editing) return;
    const basePrice = Math.max(0, editing.price);
    updateBottleSizes((list) => {
      if (list.length >= 8) {
        toast.info("You can configure up to 8 bottle sizes per drink.");
        return list;
      }
      const fallbackMl =
        presetMl ??
        [350, 500, 750, 1000, 1500].find((candidate) => !list.some((b) => b.ml === candidate)) ??
        500;
      const estimatedPrice =
        basePrice > 0
          ? Math.max(basePrice, Math.round((basePrice * (fallbackMl / 350)) / 5) * 5)
          : fallbackMl >= 1000
            ? 230
            : 150;
      const id = `bottle-${fallbackMl}ml-${Date.now().toString(36).slice(-4)}`;
      return [
        ...list,
        {
          id,
          ml: fallbackMl,
          price: estimatedPrice,
          ...(fallbackMl === 1000 ? { label: "1 Liter" } : {}),
        },
      ];
    });
  }

  function updateBottleSizeField(
    id: string,
    patch: Partial<Pick<BottleSizeOption, "ml" | "price" | "label">>,
  ) {
    updateBottleSizes((list) =>
      list.map((b) => {
        if (b.id !== id) return b;
        const next: BottleSizeOption = { ...b, ...patch };
        if (patch.label !== undefined && !patch.label.trim()) {
          delete next.label;
        }
        return next;
      }),
    );
  }

  function removeBottleSize(id: string) {
    updateBottleSizes((list) => {
      if (list.length <= 1) {
        toast.info("Keep at least one bottle size, or mark Bottle not available.");
        return list;
      }
      return list.filter((b) => b.id !== id);
    });
  }

  function toggleCupSizeAvailability(which: "regular" | "large") {
    patchDrinkOptions((opts) => {
      const nextRegular =
        which === "regular" ? !opts.regularSizeAvailable : opts.regularSizeAvailable;
      const nextLarge = which === "large" ? !opts.largeSizeAvailable : opts.largeSizeAvailable;
      if (!nextRegular && !nextLarge) {
        toast.info("Keep at least one cup size available, or turn Cup Size off.");
        return opts;
      }
      return {
        ...opts,
        regularSizeAvailable: nextRegular,
        largeSizeAvailable: nextLarge,
      };
    });
  }

  function toggleSweetnessLevel(level: SweetnessOption) {
    patchDrinkOptions((opts) => {
      const has = opts.sweetnessLevels.includes(level);
      if (has && opts.sweetnessLevels.length <= 1) {
        toast.info("Keep at least one sweetness level, or turn Sweetness off.");
        return opts;
      }
      const nextLevels = has
        ? opts.sweetnessLevels.filter((l) => l !== level)
        : SWEETNESS_OPTIONS.filter((l) => opts.sweetnessLevels.includes(l) || l === level);
      return { ...opts, sweetnessLevels: nextLevels };
    });
  }

  async function handleFileChange(file: File | undefined) {
    if (!file || !editing) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await compressMenuPhoto(file, 640, 0.82);
      setEditing((cur) => (cur ? { ...cur, image: dataUrl } : cur));
      toast.success("Photo ready — tap Save to update storefront and POS.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load photo.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function updateRecipeLine(ingredientId: string, qty: number) {
    setEditing((cur) => {
      if (!cur) return cur;
      return {
        ...cur,
        recipe: cur.recipe.map((r) =>
          r.ingredientId === ingredientId ? { ...r, qty: Math.max(0, qty) } : r,
        ),
      };
    });
  }

  function addRecipeLine(ingredientId: string) {
    setEditing((cur) => {
      if (!cur) return cur;
      const ing = cafe.ingredients.find((i) => i.id === ingredientId);
      const line: RecipeLine = { ingredientId, qty: ing?.unit === "pc" ? 1 : 10 };
      return { ...cur, recipe: [...cur.recipe, line] };
    });
  }

  function removeRecipeLine(ingredientId: string) {
    setEditing((cur) => {
      if (!cur) return cur;
      return { ...cur, recipe: cur.recipe.filter((r) => r.ingredientId !== ingredientId) };
    });
  }

  function submit() {
    if (!editing) return;
    if (!editing.name.trim()) {
      toast.error("Give the menu item a name.");
      return;
    }
    const cleanName = editing.name.trim();
    const sanitizedCustomGroups = (editing.drinkOptions?.customGroups ?? [])
      .map((g) => ({
        id: g.id,
        name: g.name.trim(),
        multiSelect: Boolean(g.multiSelect),
        options: g.options
          .map((o) => ({
            id: o.id,
            label: o.label.trim(),
            price: Math.max(0, Number(o.price) || 0),
          }))
          .filter((o) => o.label.length > 0),
      }))
      .filter((g) => g.name.length > 0 && g.options.length > 0);
    const isDrink = isDrinkMenuItem(editing);
    const rawDrinkOptions = isDrink
      ? resolveDrinkOptions({ ...editing, name: cleanName })
      : sanitizedCustomGroups.length > 0
        ? {
            temperatureEnabled: false,
            hotAvailable: false,
            icedAvailable: false,
            cupSizeEnabled: false,
            regularSizeAvailable: false,
            largeSizeAvailable: false,
            sweetnessEnabled: false,
            sweetnessLevels: [],
            customGroups: sanitizedCustomGroups,
          }
        : undefined;
    const drinkOptions = rawDrinkOptions
      ? {
          ...rawDrinkOptions,
          ...(isDrink && rawDrinkOptions.bottleSizes
            ? {
                bottleSizes: rawDrinkOptions.bottleSizes.map((b) => {
                  const ml = Math.max(50, Math.min(5000, Math.round(Number(b.ml) || 500)));
                  const price = Math.max(0, Number(b.price) || 0);
                  const label = b.label?.trim();
                  return {
                    id: b.id,
                    ml,
                    price,
                    ...(label ? { label } : {}),
                  };
                }),
              }
            : {}),
          customGroups: sanitizedCustomGroups,
        }
      : undefined;
    const payload: MenuItem = {
      ...editing,
      name: cleanName,
      description: editing.description?.trim() ?? "",
      drinkOptions,
    };
    onSaveItem(payload);
    setIsNew(false);
    setEditing(cloneItemForDraft(payload));
  }

  const unusedIngredients = editing
    ? cafe.ingredients.filter((ing) => !editing.recipe.some((r) => r.ingredientId === ing.id))
    : [];
  const draftCost = editing ? itemCost(editing, cafe.ingredients) : 0;
  const draftShare = editing ? foodCostShare(draftCost, editing.price) : 0;
  const draftOver = editing
    ? editing.price > 0 && draftShare > cafe.settings.targetFoodCost + 0.0001
    : false;
  const previewSrc = resolveMenuImage(editing?.image, menuImages);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-extrabold tracking-tight text-foreground">
            Menu &amp; Drink Options
          </h2>
          <p className="text-sm text-muted-foreground">
            Select an item to update its price, photo, recipe, or available Hot/Iced, cup size, and
            sweetness options.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onSaveCategories ? (
            <Button
              type="button"
              variant={categoriesOpen ? "secondary" : "outline"}
              onClick={() => setCategoriesOpen((open) => !open)}
              className="h-10 rounded-xl px-4 text-sm font-semibold"
            >
              <Tag className="size-4" />
              Categories ({allCategories.length})
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={() => openPasteRecipe("new")}
            className="h-10 rounded-xl px-4 text-sm font-semibold"
          >
            <ClipboardPaste className="size-4" />
            Paste recipe
          </Button>
          <Button
            onClick={openNew}
            className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold"
          >
            <Plus className="size-4" />
            Add item
          </Button>
        </div>
      </div>

      {/* Inline Manage Categories Panel */}
      {categoriesOpen && onSaveCategories ? (
        <section className="space-y-3 rounded-2xl border border-border/90 bg-card p-4 shadow-2xs sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-foreground">
                Menu &amp; Drink Categories
              </h3>
              <p className="text-xs text-muted-foreground">
                Add, rename, reorder, or remove any category. Changes sync across Menu Management,
                Counter POS, Costs &amp; Pricing, and the storefront.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCategoriesOpen(false)}
              aria-label="Close categories manager"
              className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>

          <form
            onSubmit={handleAddCategory}
            className="flex flex-wrap items-center gap-2 sm:flex-nowrap"
          >
            <Input
              value={newCategoryName}
              maxLength={32}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="e.g. Matcha, Frappes, Tea"
              aria-label="New category name"
              className="h-9 flex-1 rounded-lg text-sm"
            />
            <Button
              type="submit"
              size="sm"
              disabled={busy}
              className="h-9 shrink-0 rounded-lg px-4 text-xs font-semibold"
            >
              <Plus className="size-3.5" />
              Add Category
            </Button>
          </form>

          <ul className="space-y-1.5" aria-label="Menu categories list">
            {allCategories.map((cat, idx) => {
              const count = cafe.items.filter((i) =>
                itemMatchesCategory(i, cat, homeContent),
              ).length;
              const isRenaming = renamingCategory?.toLowerCase() === cat.toLowerCase();
              const isFirst = idx === 0;
              const isLast = idx === allCategories.length - 1;
              const canDelete = allCategories.length > 1;
              const isCatDragging = draggingCategory === cat;
              const isCatOver = dragOverCategory === cat && draggingCategory !== cat;
              return (
                <li
                  key={cat}
                  draggable={!busy && !isRenaming && Boolean(onSaveCategories)}
                  onDragStart={(e) => {
                    setDraggingCategory(cat);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", cat);
                  }}
                  onDragOver={(e) => {
                    if (!draggingCategory || draggingCategory === cat) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDragOverCategory(cat);
                  }}
                  onDragLeave={() => {
                    setDragOverCategory((cur) => (cur === cat ? null : cur));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggingCategory && draggingCategory !== cat) {
                      handleDropCategory(draggingCategory, cat);
                    }
                    setDraggingCategory(null);
                    setDragOverCategory(null);
                  }}
                  onDragEnd={() => {
                    setDraggingCategory(null);
                    setDragOverCategory(null);
                  }}
                  className={`flex flex-wrap items-center gap-2 rounded-xl border px-2.5 py-2 transition-all sm:flex-nowrap ${
                    isCatOver
                      ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                      : isCatDragging
                        ? "border-primary/40 bg-secondary/40 opacity-50"
                        : "border-border/90 bg-secondary/25"
                  }`}
                >
                  <div className="flex shrink-0 items-center gap-1">
                    {!isRenaming && onSaveCategories ? (
                      <span
                        title="Drag to reorder category"
                        className="cursor-grab text-muted-foreground/70 hover:text-foreground active:cursor-grabbing"
                      >
                        <GripVertical className="size-3.5" />
                      </span>
                    ) : null}
                    <span className="w-5 text-center font-mono text-[11px] font-semibold text-muted-foreground tabular-nums">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      disabled={busy || isFirst}
                      onClick={() => handleMoveCategory(cat, "up")}
                      aria-label={`Move ${cat} up`}
                      className="rounded-md border border-border/80 bg-background p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || isLast}
                      onClick={() => handleMoveCategory(cat, "down")}
                      aria-label={`Move ${cat} down`}
                      className="rounded-md border border-border/80 bg-background p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                  </div>

                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleRenameCategory(cat);
                      }}
                      className="flex min-w-[160px] flex-1 items-center gap-1.5"
                    >
                      <Input
                        value={renameCategoryDraft}
                        maxLength={32}
                        autoFocus
                        onChange={(e) => setRenameCategoryDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setRenamingCategory(null);
                            setRenameCategoryDraft("");
                          }
                        }}
                        aria-label={`Rename ${cat} input`}
                        className="h-8 flex-1 rounded-lg bg-background text-xs"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        aria-label="Save category name"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                      >
                        <Check className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingCategory(null);
                          setRenameCategoryDraft("");
                        }}
                        aria-label="Cancel rename"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex min-w-[120px] flex-1 items-center gap-2">
                      <span className="truncate text-xs font-bold text-foreground">{cat}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                        {count} {count === 1 ? "item" : "items"}
                      </span>
                    </div>
                  )}

                  {!isRenaming ? (
                    <div className="ml-auto flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => startRenameCategory(cat)}
                        aria-label={`Rename category ${cat}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background px-2 py-1 text-[11px] font-semibold text-foreground transition-colors hover:bg-secondary disabled:opacity-40"
                      >
                        <Pencil className="size-3" />
                        Rename
                      </button>
                      <button
                        type="button"
                        disabled={busy || !canDelete}
                        onClick={() => handleRemoveCategory(cat)}
                        aria-label={`Remove category ${cat}`}
                        title={
                          canDelete ? `Remove ${cat}` : "Keep at least one category on your menu"
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Trash2 className="size-3" />
                        Delete
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* Master-Detail Workspace */}
      <div className="overflow-hidden rounded-2xl border border-border/90 bg-card lg:grid lg:grid-cols-[minmax(0,1fr)_440px]">
        {/* Left: Searchable Categorized Catalog */}
        <div className="space-y-4 border-b border-border/80 bg-background/40 p-4 sm:p-5 lg:border-r lg:border-b-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative min-w-[180px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search drinks or pastries…"
                className="h-10 rounded-xl bg-card pl-9 text-sm"
              />
            </div>

            <div className="flex items-center gap-2">
              {onSaveItemOrder && sorted.length > 1 ? (
                <select
                  aria-label="Sort menu items"
                  defaultValue=""
                  disabled={busy}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (
                      val === "az" ||
                      val === "za" ||
                      val === "price-asc" ||
                      val === "price-desc" ||
                      val === "online-first"
                    ) {
                      handleQuickSort(val);
                    }
                    e.target.value = "";
                  }}
                  className="h-10 rounded-xl border border-input bg-card px-2.5 text-xs font-medium text-foreground"
                >
                  <option value="">Sort…</option>
                  <option value="az">Name: A → Z</option>
                  <option value="za">Name: Z → A</option>
                  <option value="price-asc">Price: Low → High</option>
                  <option value="price-desc">Price: High → Low</option>
                  <option value="online-first">Available first</option>
                </select>
              ) : null}
              <MenuViewModeSwitcher value={viewMode} onChange={handleViewModeChange} />
            </div>
          </div>
          {onSaveItemOrder && sorted.length > 1 && !query ? (
            <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
              <GripVertical className="size-3.5 shrink-0" />
              Drag and drop items to set their exact order on the storefront and POS.
            </p>
          ) : null}

          {sorted.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card px-5 py-12 text-center text-sm text-muted-foreground">
              No menu items yet. Click Add item to create your first drink or pastry.
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
              No items match &ldquo;{search}&rdquo;.
            </div>
          ) : (
            <div className="space-y-4">
              {allCategories.map((cat) => {
                const catItems = sortMenuItemsForCategory(
                  filtered.filter((item) => itemMatchesCategory(item, cat, homeContent)),
                  cat,
                  effectiveHomeContent,
                );
                if (catItems.length === 0) return null;
                return (
                  <div key={cat} className="space-y-2">
                    <div className="flex items-center justify-between px-1 text-xs font-semibold text-muted-foreground">
                      <span>{cat}</span>
                      <span>
                        {catItems.length} {catItems.length === 1 ? "item" : "items"} · Price · Cost
                      </span>
                    </div>

                    {viewMode === "grid" ? (
                      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                        {catItems.map((item) => {
                          const src = resolveMenuImage(item.image, menuImages);
                          const share = foodCostShare(itemCost(item, cafe.ingredients), item.price);
                          const over =
                            item.recipe.length > 0 && share > cafe.settings.targetFoodCost + 0.0001;
                          const selected = !isNew && editing?.id === item.id;
                          const subtitle = [
                            !item.online ? "Hidden" : null,
                            summarizeDrinkOptionsForStaff(item),
                          ]
                            .filter(Boolean)
                            .join(" · ");

                          const canDrag =
                            Boolean(onSaveItemOrder) && !query && !busy && catItems.length > 1;
                          const isDragging =
                            draggingItem?.cat === cat && draggingItem.id === item.id;
                          const isDragOver =
                            dragOverItem?.cat === cat &&
                            dragOverItem.id === item.id &&
                            draggingItem?.id !== item.id;

                          return (
                            <li
                              key={`${cat}:${item.id}`}
                              draggable={canDrag}
                              onDragStart={(e) => {
                                if (!canDrag) return;
                                setDraggingItem({ cat, id: item.id });
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/plain", item.id);
                              }}
                              onDragOver={(e) => {
                                if (!canDrag || !draggingItem || draggingItem.cat !== cat) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = "move";
                                setDragOverItem({ cat, id: item.id });
                              }}
                              onDragLeave={() => {
                                setDragOverItem((cur) =>
                                  cur?.cat === cat && cur.id === item.id ? null : cur,
                                );
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (draggingItem && draggingItem.cat === cat) {
                                  handleDropItem(cat, draggingItem.id, item.id);
                                }
                                setDraggingItem(null);
                                setDragOverItem(null);
                              }}
                              onDragEnd={() => {
                                setDraggingItem(null);
                                setDragOverItem(null);
                              }}
                              className={`transition-opacity ${isDragging ? "opacity-50" : ""}`}
                            >
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                aria-current={selected ? "true" : undefined}
                                className={`flex h-full w-full flex-col overflow-hidden rounded-xl border text-left transition-all ${
                                  isDragOver
                                    ? "border-primary ring-2 ring-primary/40"
                                    : selected
                                      ? "border-primary bg-primary/[0.06] ring-1 ring-primary"
                                      : "border-border/80 bg-card hover:border-primary/40"
                                } ${canDrag ? "cursor-grab active:cursor-grabbing" : ""}`}
                              >
                                <div className="relative aspect-[4/3] w-full overflow-hidden bg-secondary">
                                  {src ? (
                                    <img
                                      src={src}
                                      alt={item.name}
                                      referrerPolicy="no-referrer"
                                      className="size-full object-cover"
                                    />
                                  ) : (
                                    <div className="flex size-full items-center justify-center">
                                      <Coffee className="size-6 text-muted-foreground" />
                                    </div>
                                  )}
                                  {canDrag ? (
                                    <span
                                      aria-hidden
                                      className="absolute bottom-1.5 left-1.5 inline-flex size-5 items-center justify-center rounded-md bg-black/55 text-white"
                                    >
                                      <GripVertical className="size-3" />
                                    </span>
                                  ) : null}
                                  {!item.online ? (
                                    <span className="absolute left-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">
                                      Hidden
                                    </span>
                                  ) : null}
                                  {(() => {
                                    const badge = resolveMenuItemBadge(
                                      homeContent,
                                      item.id,
                                      fallbackFeaturedId,
                                    );
                                    return badge ? (
                                      <span className="absolute right-1.5 top-1.5 inline-flex max-w-[calc(100%-12px)] items-center gap-0.5 truncate rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#0B1B3B] shadow-xs">
                                        <Star className="size-2.5 shrink-0 fill-[#FFD400] text-[#FFD400]" />
                                        <span className="truncate">{badge}</span>
                                      </span>
                                    ) : null;
                                  })()}
                                </div>
                                <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5">
                                  <div>
                                    <p className="line-clamp-2 text-xs font-bold leading-snug text-foreground">
                                      {item.name}
                                    </p>
                                    <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                                      {subtitle || "All options"}
                                    </p>
                                  </div>
                                  <div className="flex items-baseline justify-between gap-1 pt-1">
                                    <span className="font-display text-xs font-extrabold tabular-nums text-[#0052FF]">
                                      {money(item.price, cafe.settings.currency)}
                                    </span>
                                    {item.recipe.length > 0 ? (
                                      <span
                                        className={`font-mono text-[10px] tabular-nums ${
                                          over ? "font-semibold text-low" : "text-muted-foreground"
                                        }`}
                                      >
                                        {Math.round(share * 100)}%
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : viewMode === "compact" ? (
                      <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-card">
                        {catItems.map((item) => {
                          const share = foodCostShare(itemCost(item, cafe.ingredients), item.price);
                          const over =
                            item.recipe.length > 0 && share > cafe.settings.targetFoodCost + 0.0001;
                          const selected = !isNew && editing?.id === item.id;

                          const canDrag =
                            Boolean(onSaveItemOrder) && !query && !busy && catItems.length > 1;
                          const isDragging =
                            draggingItem?.cat === cat && draggingItem.id === item.id;
                          const isDragOver =
                            dragOverItem?.cat === cat &&
                            dragOverItem.id === item.id &&
                            draggingItem?.id !== item.id;

                          return (
                            <li
                              key={`${cat}:${item.id}`}
                              draggable={canDrag}
                              onDragStart={(e) => {
                                if (!canDrag) return;
                                setDraggingItem({ cat, id: item.id });
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/plain", item.id);
                              }}
                              onDragOver={(e) => {
                                if (!canDrag || !draggingItem || draggingItem.cat !== cat) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = "move";
                                setDragOverItem({ cat, id: item.id });
                              }}
                              onDragLeave={() => {
                                setDragOverItem((cur) =>
                                  cur?.cat === cat && cur.id === item.id ? null : cur,
                                );
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (draggingItem && draggingItem.cat === cat) {
                                  handleDropItem(cat, draggingItem.id, item.id);
                                }
                                setDraggingItem(null);
                                setDragOverItem(null);
                              }}
                              onDragEnd={() => {
                                setDraggingItem(null);
                                setDragOverItem(null);
                              }}
                              className={isDragging ? "opacity-50" : ""}
                            >
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                aria-current={selected ? "true" : undefined}
                                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                                  isDragOver
                                    ? "bg-primary/15 ring-2 ring-inset ring-primary/50"
                                    : selected
                                      ? "bg-primary/[0.08] font-semibold"
                                      : "hover:bg-secondary/40"
                                } ${canDrag ? "cursor-grab active:cursor-grabbing" : ""}`}
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                  {canDrag ? (
                                    <GripVertical
                                      className="size-3.5 shrink-0 text-muted-foreground/60"
                                      aria-hidden
                                    />
                                  ) : null}
                                  <span
                                    className={`size-2 shrink-0 rounded-full ${
                                      item.online ? "bg-emerald-500" : "bg-muted-foreground/40"
                                    }`}
                                    aria-hidden
                                  />
                                  <span className="truncate text-xs font-bold text-foreground">
                                    {item.name}
                                  </span>
                                  {!item.online ? (
                                    <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                      Hidden
                                    </span>
                                  ) : null}
                                  {(() => {
                                    const badge = resolveMenuItemBadge(
                                      homeContent,
                                      item.id,
                                      fallbackFeaturedId,
                                    );
                                    return badge ? (
                                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#FFD400]/25 px-2 py-0.5 text-[10px] font-bold text-[#0B1B3B] dark:text-amber-200">
                                        <Star className="size-2.5 fill-[#FFD400] text-[#FFD400]" />
                                        {badge}
                                      </span>
                                    ) : null;
                                  })()}
                                </div>
                                <div className="flex shrink-0 items-center gap-2.5">
                                  {item.recipe.length > 0 ? (
                                    <span
                                      className={`font-mono text-[11px] tabular-nums ${
                                        over ? "font-semibold text-low" : "text-muted-foreground"
                                      }`}
                                    >
                                      {Math.round(share * 100)}%
                                    </span>
                                  ) : null}
                                  <span className="font-display text-xs font-extrabold tabular-nums text-[#0052FF]">
                                    {money(item.price, cafe.settings.currency)}
                                  </span>
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <ul className="space-y-1.5">
                        {catItems.map((item) => {
                          const src = resolveMenuImage(item.image, menuImages);
                          const share = foodCostShare(itemCost(item, cafe.ingredients), item.price);
                          const over =
                            item.recipe.length > 0 && share > cafe.settings.targetFoodCost + 0.0001;
                          const selected = !isNew && editing?.id === item.id;
                          const subtitle = [
                            !item.online ? "Hidden from storefront" : null,
                            summarizeDrinkOptionsForStaff(item),
                          ]
                            .filter(Boolean)
                            .join(" · ");

                          const canDrag =
                            Boolean(onSaveItemOrder) && !query && !busy && catItems.length > 1;
                          const isDragging =
                            draggingItem?.cat === cat && draggingItem.id === item.id;
                          const isDragOver =
                            dragOverItem?.cat === cat &&
                            dragOverItem.id === item.id &&
                            draggingItem?.id !== item.id;

                          return (
                            <li
                              key={`${cat}:${item.id}`}
                              draggable={canDrag}
                              onDragStart={(e) => {
                                if (!canDrag) return;
                                setDraggingItem({ cat, id: item.id });
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/plain", item.id);
                              }}
                              onDragOver={(e) => {
                                if (!canDrag || !draggingItem || draggingItem.cat !== cat) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = "move";
                                setDragOverItem({ cat, id: item.id });
                              }}
                              onDragLeave={() => {
                                setDragOverItem((cur) =>
                                  cur?.cat === cat && cur.id === item.id ? null : cur,
                                );
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (draggingItem && draggingItem.cat === cat) {
                                  handleDropItem(cat, draggingItem.id, item.id);
                                }
                                setDraggingItem(null);
                                setDragOverItem(null);
                              }}
                              onDragEnd={() => {
                                setDraggingItem(null);
                                setDragOverItem(null);
                              }}
                              className={isDragging ? "opacity-50" : ""}
                            >
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                aria-current={selected ? "true" : undefined}
                                className={`flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all ${
                                  isDragOver
                                    ? "border-primary bg-primary/10 ring-2 ring-primary/40"
                                    : selected
                                      ? "border-primary bg-primary/[0.06]"
                                      : "border-border/80 bg-card hover:border-border"
                                } ${canDrag ? "cursor-grab active:cursor-grabbing" : ""}`}
                              >
                                {canDrag ? (
                                  <GripVertical
                                    className="size-4 shrink-0 text-muted-foreground/60"
                                    aria-hidden
                                  />
                                ) : null}
                                <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-secondary">
                                  {src ? (
                                    <img
                                      src={src}
                                      alt={item.name}
                                      referrerPolicy="no-referrer"
                                      className="size-full object-cover"
                                    />
                                  ) : (
                                    <Coffee className="size-4 text-muted-foreground" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-foreground">
                                    <span className="truncate">{item.name}</span>
                                    {(() => {
                                      const badge = resolveMenuItemBadge(
                                        homeContent,
                                        item.id,
                                        fallbackFeaturedId,
                                      );
                                      return badge ? (
                                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#FFD400]/25 px-2 py-0.5 text-[10px] font-bold text-[#0B1B3B] dark:text-amber-200">
                                          <Star className="size-2.5 fill-[#FFD400] text-[#FFD400]" />
                                          {badge}
                                        </span>
                                      ) : null;
                                    })()}
                                  </p>
                                  <p className="truncate text-xs text-muted-foreground">
                                    {subtitle || "All options available"}
                                  </p>
                                </div>
                                <div className="text-right">
                                  <p className="font-display text-sm font-bold tabular-nums text-foreground">
                                    {money(item.price, cafe.settings.currency)}
                                  </p>
                                  {item.recipe.length > 0 ? (
                                    <p
                                      className={`font-mono text-[11px] tabular-nums ${
                                        over ? "font-semibold text-low" : "text-muted-foreground"
                                      }`}
                                    >
                                      {Math.round(share * 100)}% cost
                                    </p>
                                  ) : null}
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Live Item & Drink Options Inspector */}
        <div ref={inspectorRef} className="bg-card p-5">
          {editing ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-border/80 pb-3">
                <div>
                  <h3 className="font-display text-base font-extrabold text-foreground">
                    {isNew ? "New menu item" : "Inspector"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Updates sync across the storefront and counter till.
                  </p>
                </div>
                {isNew ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setIsNew(false);
                      setEditing(sorted[0] ? cloneItemForDraft(sorted[0]) : null);
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
              </div>

              {/* Photo + Name */}
              <div className="flex items-start gap-3.5">
                <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-secondary">
                  {previewSrc ? (
                    <img
                      src={previewSrc}
                      alt={editing.name || "Item preview"}
                      referrerPolicy="no-referrer"
                      className="size-full object-cover"
                    />
                  ) : (
                    <Coffee className="size-7 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="grid gap-1">
                    <Label htmlFor="item-name" className="text-xs font-semibold">
                      Name
                    </Label>
                    <Input
                      id="item-name"
                      value={editing.name}
                      placeholder="Spanish Latte"
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      className="h-9 rounded-lg text-sm font-medium"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleFileChange(e.target.files?.[0])}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                      className="h-8 rounded-lg px-2.5 text-xs"
                    >
                      <ImagePlus className="size-3.5" />
                      {uploading ? "Processing…" : previewSrc ? "Change photo" : "Upload photo"}
                    </Button>
                    {editing.image ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditing({ ...editing, image: undefined })}
                        className="h-8 rounded-lg px-2 text-xs text-muted-foreground"
                      >
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Price + Category */}
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1">
                  <Label htmlFor="item-price" className="text-xs font-semibold">
                    Price ({cafe.settings.currency})
                  </Label>
                  <Input
                    id="item-price"
                    type="number"
                    min="0"
                    step="any"
                    value={editing.price}
                    onChange={(e) =>
                      setEditing({ ...editing, price: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="h-9 rounded-lg font-mono text-sm tabular-nums"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="item-category" className="text-xs font-semibold">
                    Category
                  </Label>
                  <select
                    id="item-category"
                    value={editing.category}
                    onChange={(e) => {
                      const nextCategory = e.target.value as Category;
                      setEditing((cur) => {
                        if (!cur) return cur;
                        const prevExtras = resolveItemCategories(cur, homeContent).filter(
                          (c) =>
                            c.toLowerCase() !== cur.category.toLowerCase() &&
                            c.toLowerCase() !== nextCategory.toLowerCase(),
                        );
                        return {
                          ...cur,
                          category: nextCategory,
                          categories: [nextCategory, ...prevExtras],
                          drinkOptions:
                            nextCategory === "Pastry"
                              ? undefined
                              : (cur.drinkOptions ??
                                defaultDrinkOptionsForItem({
                                  id: cur.id,
                                  name: cur.name,
                                  category: nextCategory,
                                })),
                        };
                      });
                    }}
                    className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    {allCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Additional Categories (Multi-Category Support) */}
              {allCategories.length > 1 ? (
                <div className="space-y-2 rounded-xl border border-border/90 bg-secondary/25 px-3.5 py-3">
                  <div>
                    <p className="text-xs font-bold text-foreground">Also show in categories</p>
                    <p className="text-[11px] text-muted-foreground">
                      Pick extra sections so this item appears in multiple categories (e.g. Coffee
                      and Ube Series).
                    </p>
                  </div>
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="group"
                    aria-label="Additional categories"
                  >
                    {allCategories
                      .filter((c) => c.toLowerCase() !== editing.category.toLowerCase())
                      .map((cat) => {
                        const active = resolveItemCategories(editing, homeContent).some(
                          (c) => c.toLowerCase() === cat.toLowerCase(),
                        );
                        return (
                          <button
                            key={cat}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleExtraCategory(cat)}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"
                            }`}
                          >
                            {active ? `✓ ${cat}` : `+ ${cat}`}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ) : null}

              {/* Custom Product Description */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="item-description" className="text-xs font-bold">
                    Description
                  </Label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {(editing.description ?? "").length}/240
                    </span>
                    {editing.description?.trim() ? (
                      <button
                        type="button"
                        aria-label="Clear description"
                        onClick={() => setEditing({ ...editing, description: "" })}
                        className="text-[11px] font-semibold text-muted-foreground hover:text-destructive"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                </div>
                <textarea
                  id="item-description"
                  rows={2}
                  maxLength={240}
                  value={editing.description ?? ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  placeholder={
                    getMenuItemDisplayInfo({ ...editing, description: undefined }).description
                  }
                  className="flex w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                />
                <p className="text-[11px] text-muted-foreground">
                  Shown on the storefront menu, featured banner, and drink customizer. Leave blank
                  to use the default text.
                </p>
              </div>

              {/* Storefront Visibility */}
              <div className="flex items-center justify-between rounded-xl border border-border/90 px-3.5 py-2.5">
                <div>
                  <p className="text-xs font-bold text-foreground">Show on storefront</p>
                  <p className="text-[11px] text-muted-foreground">
                    Visible to customers ordering online
                  </p>
                </div>
                <Switch
                  checked={editing.online}
                  onCheckedChange={(online) => setEditing({ ...editing, online })}
                />
              </div>

              {/* Menu Badge / Favorite Text */}
              <div className="space-y-2 rounded-xl border border-border/90 bg-secondary/25 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <Label
                      htmlFor="item-badge-text"
                      className="flex items-center gap-1 text-xs font-bold"
                    >
                      <Star className="size-3.5 fill-[#FFD400] text-[#FFD400]" aria-hidden />
                      Menu badge text
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Highlight multiple drinks or pastries with labels like Favorite, Best Seller,
                      or New.
                    </p>
                  </div>
                  {badgeDraft.trim() ? (
                    <button
                      type="button"
                      disabled={busy || !onSaveMenuBadge}
                      onClick={() => {
                        setBadgeDraft("");
                        if (!isNew && onSaveMenuBadge) onSaveMenuBadge(editing.id, null);
                      }}
                      className="text-[11px] font-semibold text-muted-foreground hover:text-destructive"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    id="item-badge-text"
                    value={badgeDraft}
                    maxLength={28}
                    disabled={isNew || !onSaveMenuBadge}
                    placeholder={
                      isNew ? "Save item first to add a badge" : "e.g. Favorite, Best Seller"
                    }
                    onChange={(e) => setBadgeDraft(e.target.value)}
                    className="h-9 rounded-lg text-sm"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || isNew || !onSaveMenuBadge}
                    onClick={() => {
                      if (!onSaveMenuBadge) return;
                      onSaveMenuBadge(editing.id, badgeDraft.trim() || null);
                    }}
                    className="h-9 shrink-0 rounded-lg px-3 text-xs font-semibold"
                  >
                    Apply
                  </Button>
                </div>
                {!isNew && onSaveMenuBadge ? (
                  <div className="flex flex-wrap gap-1.5">
                    {MENU_BADGE_PRESETS.map((preset) => {
                      const active = badgeDraft.trim().toLowerCase() === preset.toLowerCase();
                      return (
                        <button
                          key={preset}
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            const next = active ? null : preset;
                            setBadgeDraft(next ?? "");
                            onSaveMenuBadge(editing.id, next);
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-foreground hover:bg-secondary"
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {/* Drink Options & Availability */}
              {isDrinkMenuItem(editing) ? (
                (() => {
                  const opts = resolveDrinkOptions(editing);
                  return (
                    <div className="space-y-3 border-t border-border/80 pt-4">
                      <div>
                        <p className="font-display text-sm font-bold text-foreground">
                          Drink options &amp; availability
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Mark specific options not available, or turn off sections that do not
                          apply.
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {/* Serving Type */}
                        <div className="space-y-2 rounded-xl border border-border/90 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-foreground">Serving Type</span>
                            <Switch
                              aria-label="Enable temperature options"
                              checked={opts.temperatureEnabled}
                              onCheckedChange={(temperatureEnabled) =>
                                patchDrinkOptions((cur) => ({ ...cur, temperatureEnabled }))
                              }
                            />
                          </div>
                          {opts.temperatureEnabled ? (
                            <div className="space-y-1.5">
                              <button
                                type="button"
                                aria-pressed={opts.hotAvailable}
                                onClick={() => toggleTemperatureAvailability("hot")}
                                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                  opts.hotAvailable
                                    ? "border-primary/40 bg-primary/[0.08] text-primary"
                                    : "border-border bg-secondary/60 text-muted-foreground"
                                }`}
                              >
                                <span className={!opts.hotAvailable ? "line-through" : undefined}>
                                  Hot
                                </span>
                                <span className="text-[10px] font-medium">
                                  {opts.hotAvailable ? "Available" : "Not available"}
                                </span>
                              </button>
                              <button
                                type="button"
                                aria-pressed={opts.icedAvailable}
                                onClick={() => toggleTemperatureAvailability("iced")}
                                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                  opts.icedAvailable
                                    ? "border-primary/40 bg-primary/[0.08] text-primary"
                                    : "border-border bg-secondary/60 text-muted-foreground"
                                }`}
                              >
                                <span className={!opts.icedAvailable ? "line-through" : undefined}>
                                  Iced
                                </span>
                                <span className="text-[10px] font-medium">
                                  {opts.icedAvailable ? "Available" : "Not available"}
                                </span>
                              </button>
                              <button
                                type="button"
                                aria-pressed={opts.bottleAvailable !== false}
                                onClick={() => toggleTemperatureAvailability("bottle")}
                                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                  opts.bottleAvailable !== false
                                    ? "border-primary/40 bg-primary/[0.08] text-primary"
                                    : "border-border bg-secondary/60 text-muted-foreground"
                                }`}
                              >
                                <span
                                  className={
                                    opts.bottleAvailable === false ? "line-through" : undefined
                                  }
                                >
                                  Bottle
                                </span>
                                <span className="text-[10px] font-medium">
                                  {opts.bottleAvailable !== false ? "Available" : "Not available"}
                                </span>
                              </button>
                            </div>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">
                              Hidden for this drink
                            </p>
                          )}
                        </div>

                        {/* Cup Size */}
                        <div className="space-y-2 rounded-xl border border-border/90 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-foreground">Cup Size</span>
                            <Switch
                              aria-label="Enable cup size options"
                              checked={opts.cupSizeEnabled}
                              onCheckedChange={(cupSizeEnabled) =>
                                patchDrinkOptions((cur) => ({ ...cur, cupSizeEnabled }))
                              }
                            />
                          </div>
                          {opts.cupSizeEnabled ? (
                            <div className="space-y-1.5">
                              {CUP_SIZE_OPTIONS.map((sizeOpt) => {
                                const isLarge = sizeOpt.label === "16oz Large";
                                const available = isLarge
                                  ? opts.largeSizeAvailable
                                  : opts.regularSizeAvailable;
                                return (
                                  <button
                                    key={sizeOpt.label}
                                    type="button"
                                    aria-pressed={available}
                                    onClick={() =>
                                      toggleCupSizeAvailability(isLarge ? "large" : "regular")
                                    }
                                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                      available
                                        ? "border-primary/40 bg-primary/[0.08] text-primary"
                                        : "border-border bg-secondary/60 text-muted-foreground"
                                    }`}
                                  >
                                    <span className={!available ? "line-through" : undefined}>
                                      {sizeOpt.shortLabel}
                                    </span>
                                    <span className="text-[10px] font-medium">
                                      {available ? "Available" : "Not available"}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">Single default size</p>
                          )}
                        </div>
                      </div>

                      {/* Customizable Bottle ml Sizes & Pricing */}
                      {opts.temperatureEnabled && opts.bottleAvailable !== false
                        ? (() => {
                            const bottleList =
                              opts.bottleSizes && opts.bottleSizes.length > 0
                                ? opts.bottleSizes
                                : defaultBottleSizesForPrice(editing.price);
                            const quickMlPresets = [350, 500, 750, 1000] as const;
                            return (
                              <div className="space-y-2.5 rounded-xl border border-border/90 p-3">
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <p className="text-xs font-bold text-foreground">
                                      Bottle sizes (custom ml &amp; price)
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      Set any ml volume and price shown when customers pick Bottle.
                                    </p>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => addBottleSize()}
                                    className="h-7 shrink-0 rounded-lg px-2 text-[11px] font-semibold"
                                  >
                                    <Plus className="size-3" />
                                    Add ml
                                  </Button>
                                </div>

                                <div className="space-y-2">
                                  {bottleList.map((b, idx) => (
                                    <div
                                      key={b.id}
                                      className="grid grid-cols-[minmax(0,92px)_minmax(0,1fr)_minmax(0,88px)_auto] items-center gap-1.5 rounded-lg border border-border/80 bg-secondary/35 p-2"
                                    >
                                      <div className="relative">
                                        <Input
                                          type="number"
                                          min="50"
                                          max="5000"
                                          step="10"
                                          aria-label={`Bottle volume ${idx + 1} (ml)`}
                                          value={b.ml}
                                          onChange={(e) =>
                                            updateBottleSizeField(b.id, {
                                              ml: Math.max(
                                                0,
                                                Math.round(Number(e.target.value) || 0),
                                              ),
                                            })
                                          }
                                          className="h-8 rounded-md bg-card pr-7 font-mono text-xs tabular-nums"
                                        />
                                        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground">
                                          ml
                                        </span>
                                      </div>
                                      <Input
                                        type="text"
                                        maxLength={32}
                                        aria-label={`Bottle label ${idx + 1}`}
                                        value={b.label ?? ""}
                                        placeholder={formatBottleDisplayLabel({
                                          id: b.id,
                                          ml: b.ml,
                                          price: b.price,
                                        })}
                                        onChange={(e) =>
                                          updateBottleSizeField(b.id, { label: e.target.value })
                                        }
                                        className="h-8 rounded-md bg-card px-2 text-xs"
                                      />
                                      <div className="relative">
                                        <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[11px] font-semibold text-muted-foreground">
                                          {cafe.settings.currency}
                                        </span>
                                        <Input
                                          type="number"
                                          min="0"
                                          step="any"
                                          aria-label={`Bottle price ${idx + 1}`}
                                          value={b.price}
                                          onChange={(e) =>
                                            updateBottleSizeField(b.id, {
                                              price: Math.max(0, Number(e.target.value) || 0),
                                            })
                                          }
                                          className="h-8 rounded-md bg-card pl-5 font-mono text-xs tabular-nums"
                                        />
                                      </div>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        disabled={bottleList.length <= 1}
                                        onClick={() => removeBottleSize(b.id)}
                                        className="size-7 text-muted-foreground hover:text-destructive"
                                        aria-label={`Remove bottle size ${idx + 1}`}
                                      >
                                        <X className="size-3.5" />
                                      </Button>
                                    </div>
                                  ))}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    Quick add:
                                  </span>
                                  {quickMlPresets.map((ml) => {
                                    const exists = bottleList.some((b) => b.ml === ml);
                                    return (
                                      <button
                                        key={ml}
                                        type="button"
                                        disabled={exists}
                                        onClick={() => addBottleSize(ml)}
                                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums transition-colors ${
                                          exists
                                            ? "cursor-not-allowed border-border/60 bg-secondary/40 text-muted-foreground/50"
                                            : "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary"
                                        }`}
                                      >
                                        +{ml === 1000 ? "1L (1000ml)" : `${ml}ml`}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()
                        : null}

                      {/* Sweetness */}
                      <div className="space-y-2 rounded-xl border border-border/90 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-foreground">Sweetness</p>
                            <p className="text-[11px] text-muted-foreground">
                              {opts.sweetnessEnabled
                                ? "Turn off for unsweetened drinks like Americano"
                                : "Turned off — hidden from customers"}
                            </p>
                          </div>
                          <Switch
                            aria-label="Enable sweetness options"
                            checked={opts.sweetnessEnabled}
                            onCheckedChange={(sweetnessEnabled) =>
                              patchDrinkOptions((cur) => ({ ...cur, sweetnessEnabled }))
                            }
                          />
                        </div>
                        {opts.sweetnessEnabled ? (
                          <div className="grid grid-cols-3 gap-2 pt-0.5">
                            {SWEETNESS_OPTIONS.map((level) => {
                              const available = opts.sweetnessLevels.includes(level);
                              return (
                                <button
                                  key={level}
                                  type="button"
                                  aria-pressed={available}
                                  onClick={() => toggleSweetnessLevel(level)}
                                  className={`flex h-9 flex-col items-center justify-center rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                                    available
                                      ? "border-primary/40 bg-primary/[0.08] text-primary"
                                      : "border-border bg-secondary/60 text-muted-foreground"
                                  }`}
                                >
                                  <span className={!available ? "line-through" : undefined}>
                                    {level}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <p className="rounded-xl bg-secondary/60 px-3.5 py-2.5 text-xs text-muted-foreground">
                  Pastries add directly to the cart unless you add custom options below.
                </p>
              )}

              {/* Custom Option Groups (e.g. Ice Level, Espresso Shot, Milk Swap, Add-ons) */}
              {(() => {
                const customGroups = editing.drinkOptions?.customGroups ?? [];
                return (
                  <div className="space-y-3 border-t border-border/80 pt-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-foreground">
                          Custom option groups
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Add customizable choices like Ice level, Espresso shots, Milk swaps, or
                          Add-ons with optional extra prices.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => addCustomGroup()}
                        className="h-8 shrink-0 rounded-lg px-2.5 text-xs font-semibold"
                      >
                        <Plus className="size-3.5" />
                        New group
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Quick add:
                      </span>
                      {CUSTOM_OPTION_GROUP_PRESETS.map((preset) => {
                        const exists = customGroups.some(
                          (g) => g.name.trim().toLowerCase() === preset.name.toLowerCase(),
                        );
                        return (
                          <button
                            key={preset.presetKey}
                            type="button"
                            disabled={exists}
                            onClick={() => addCustomGroup(preset)}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                              exists
                                ? "cursor-not-allowed border-border/60 bg-secondary/40 text-muted-foreground/50"
                                : "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary"
                            }`}
                          >
                            + {preset.name}
                          </button>
                        );
                      })}
                    </div>

                    {customGroups.length === 0 ? (
                      <p className="rounded-xl bg-secondary/45 px-3 py-2 text-xs text-muted-foreground">
                        No custom option groups yet. Tap a preset above or click New group.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {customGroups.map((group) => (
                          <div
                            key={group.id}
                            className="space-y-2 rounded-xl border border-border/90 bg-secondary/20 p-3"
                          >
                            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                              <Input
                                value={group.name}
                                maxLength={40}
                                onChange={(e) =>
                                  updateCustomGroup(group.id, { name: e.target.value })
                                }
                                placeholder="Group name (e.g. Ice Level)"
                                aria-label="Option group name"
                                className="h-8 flex-1 rounded-lg bg-background text-xs font-semibold"
                              />
                              <button
                                type="button"
                                aria-pressed={group.multiSelect}
                                onClick={() =>
                                  updateCustomGroup(group.id, {
                                    multiSelect: !group.multiSelect,
                                  })
                                }
                                className={`h-8 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                                  group.multiSelect
                                    ? "border-primary/40 bg-primary/[0.08] text-primary"
                                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                {group.multiSelect ? "Pick any" : "Pick one"}
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove option group ${group.name || "untitled"}`}
                                onClick={() => removeCustomGroup(group.id)}
                                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-background text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              {group.options.map((opt) => (
                                <div key={opt.id} className="flex items-center gap-2">
                                  <Input
                                    value={opt.label}
                                    maxLength={40}
                                    onChange={(e) =>
                                      updateCustomChoice(group.id, opt.id, {
                                        label: e.target.value,
                                      })
                                    }
                                    placeholder="Choice (e.g. Double Shot)"
                                    aria-label="Option choice label"
                                    className="h-8 flex-1 rounded-lg bg-background text-xs"
                                  />
                                  <div className="relative w-24 shrink-0">
                                    <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[11px] text-muted-foreground">
                                      +{cafe.settings.currency}
                                    </span>
                                    <Input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={opt.price}
                                      onChange={(e) =>
                                        updateCustomChoice(group.id, opt.id, {
                                          price: Math.max(0, Number(e.target.value) || 0),
                                        })
                                      }
                                      aria-label={`Extra price for ${opt.label || "choice"}`}
                                      className="h-8 rounded-lg bg-background pl-7 text-right font-mono text-xs tabular-nums"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    aria-label={`Remove choice ${opt.label || "choice"}`}
                                    disabled={group.options.length <= 1}
                                    onClick={() => removeCustomChoice(group.id, opt.id)}
                                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30"
                                  >
                                    <X className="size-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>

                            <button
                              type="button"
                              onClick={() => addCustomChoice(group.id)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/[0.08]"
                            >
                              <Plus className="size-3" />
                              Add choice
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Recipe per serving */}
              <div className="space-y-2 border-t border-border/80 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-bold">Recipe per serving</Label>
                  <button
                    type="button"
                    onClick={() => openPasteRecipe("update")}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                  >
                    <ClipboardPaste className="size-3" />
                    Paste recipe
                  </button>
                </div>
                {editing.recipe.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No ingredients linked yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {editing.recipe.map((line) => {
                      const ing = cafe.ingredients.find((i) => i.id === line.ingredientId);
                      if (!ing) return null;
                      const y = cafe.settings.ingredientYields?.[ing.id];
                      const yMl = y ? extractedVolumeMl(line.qty, y) : 0;
                      const uCost = unitCost(ing);
                      const lineCost = (Number(line.qty) || 0) * uCost;
                      const unitCostLabel =
                        uCost > 0 && uCost < 1
                          ? `${cafe.settings.currency}${uCost.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`
                          : money(uCost, cafe.settings.currency);
                      return (
                        <div
                          key={line.ingredientId}
                          className="space-y-1 rounded-lg border border-border/70 bg-background px-2.5 py-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="flex-1 truncate text-xs font-medium text-foreground">
                              {ing.name}
                              {yMl > 0 ? (
                                <span className="ml-1.5 font-mono text-[11px] font-normal tabular-nums text-primary">
                                  (→ {yMl} ml)
                                </span>
                              ) : null}
                            </span>
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              value={line.qty}
                              onChange={(e) =>
                                updateRecipeLine(line.ingredientId, Number(e.target.value) || 0)
                              }
                              className="h-8 w-20 text-right font-mono text-xs tabular-nums"
                            />
                            <span className="w-6 text-xs text-muted-foreground">{ing.unit}</span>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => removeRecipeLine(line.ingredientId)}
                              className="size-7 shrink-0"
                              aria-label={`Remove ${ing.name}`}
                            >
                              <X className="size-3.5" />
                            </Button>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-border/50 pt-1 text-[11px] text-muted-foreground">
                            <span>
                              Cost per unit ({cafe.settings.currency}):{" "}
                              <span className="font-mono font-semibold tabular-nums text-foreground">
                                {unitCostLabel}/{ing.unit}
                              </span>
                            </span>
                            <span>
                              Ingredient cost ({cafe.settings.currency}):{" "}
                              <span className="font-mono font-bold tabular-nums text-foreground">
                                {money(lineCost, cafe.settings.currency)}
                              </span>
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex items-center justify-between rounded-lg bg-secondary/70 px-3 py-2 text-xs">
                      <span className="font-semibold text-foreground">
                        Recipe total ({cafe.settings.currency})
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                        {money(draftCost, cafe.settings.currency)}
                      </span>
                    </div>
                  </div>
                )}
                {(() => {
                  const vol = recipeVolumeSummary(
                    editing,
                    cafe.ingredients,
                    cafe.settings.ingredientYields,
                  );
                  if (vol.totalMl <= 0) return null;
                  const breakdown = formatRecipeVolumeBreakdown(vol);
                  return (
                    <div className="space-y-0.5 rounded-lg bg-secondary/45 px-3 py-2 text-[11px] text-muted-foreground">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>{breakdown || "Recipe total"}</span>
                        <span className="font-mono font-bold tabular-nums text-foreground">
                          {vol.totalMl} {vol.otherGrams > 0 ? "ml/g" : "ml"} total
                        </span>
                      </div>
                      {vol.excludedNames.length > 0 || vol.otherGrams > 0 ? (
                        <p className="text-[10px] text-muted-foreground/85">
                          {[
                            vol.excludedNames.length > 0
                              ? `Excludes ${vol.excludedNames.join(", ")} (pc)`
                              : undefined,
                            vol.otherGrams > 0 ? "Other (g) counted 1g ≈ 1ml" : undefined,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  );
                })()}
                {unusedIngredients.length > 0 ? (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        addRecipeLine(e.target.value);
                        e.target.value = "";
                      }
                    }}
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs"
                  >
                    <option value="">+ Add an ingredient…</option>
                    {unusedIngredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              {/* Profit Summary & Primary Actions */}
              <div className="space-y-3 border-t border-border/80 pt-4">
                {editing.recipe.length > 0 ? (
                  <div className="flex items-baseline justify-between rounded-xl bg-secondary/50 px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-muted-foreground">Gross profit</p>
                      <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                        {money(editing.price - draftCost, cafe.settings.currency)}{" "}
                        <span className="font-normal text-muted-foreground">
                          (cost {money(draftCost, cafe.settings.currency)})
                        </span>
                      </p>
                      {draftOver ? (
                        <p className="mt-0.5 text-[11px] font-medium text-low">
                          {money(
                            suggestedPrice(draftCost, cafe.settings.targetFoodCost),
                            cafe.settings.currency,
                          )}{" "}
                          hits your {Math.round(cafe.settings.targetFoodCost * 100)}% target
                        </p>
                      ) : null}
                    </div>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        draftOver ? "text-low" : "text-muted-foreground"
                      }`}
                    >
                      {editing.price > 0 ? `${Math.round(draftShare * 100)}% cost` : "—"}
                    </span>
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-2">
                  {!isNew ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => onDeleteItem(editing)}
                      className="h-10 rounded-full px-4 text-xs font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                      Remove
                    </Button>
                  ) : (
                    <span />
                  )}

                  <Button
                    type="button"
                    disabled={busy || uploading}
                    onClick={submit}
                    className="h-10 rounded-full bg-primary px-6 font-display text-xs font-bold text-primary-foreground shadow-sm"
                  >
                    Save
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center text-center">
              <p className="font-display text-sm font-bold text-foreground">No item selected</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pick an item on the left or click Add item to create a new drink or pastry.
              </p>
            </div>
          )}
        </div>
      </div>

      <PasteRecipeDialog
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        ingredients={cafe.ingredients}
        ingredientYields={cafe.settings.ingredientYields}
        categories={allCategories}
        defaultCategory={allCategories[0] ?? "Coffee"}
        currentItemName={editing?.name || (editing && isNew ? "New item" : null)}
        defaultMode={pasteDefaultMode}
        onCreateIngredient={onCreateIngredient}
        onApply={handleApplyPastedRecipe}
      />
    </div>
  );
}
