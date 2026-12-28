// Clean, idempotent Supabase schema setup script for fresh databases.
// Kept in src/lib/ (separate from drizzle/ migrations) for guided first-time setup in the staff console.
export const SUPABASE_SETUP_SQL = `-- Roxpresso / Cafe Database Setup (safe to run multiple times)

CREATE TABLE IF NOT EXISTS public.cafe_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  cafe_name text NOT NULL DEFAULT 'Roxpresso',
  currency text NOT NULL DEFAULT '₱',
  shop_open boolean NOT NULL DEFAULT true,
  gcash_number text,
  gcash_name text,
  target_food_cost numeric NOT NULL DEFAULT 0.3,
  examples boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.cafe_settings TO anon;
GRANT SELECT, UPDATE ON public.cafe_settings TO authenticated;
GRANT ALL ON public.cafe_settings TO service_role;
ALTER TABLE public.cafe_settings ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "Anyone can read cafe settings" ON public.cafe_settings FOR SELECT TO anon, authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can change cafe settings" ON public.cafe_settings FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.ingredients (
  id text PRIMARY KEY,
  name text NOT NULL,
  unit text NOT NULL DEFAULT 'g' CHECK (unit IN ('g','ml','pc')),
  pack_size numeric NOT NULL DEFAULT 0,
  pack_cost numeric NOT NULL DEFAULT 0,
  stock numeric NOT NULL DEFAULT 0,
  low_at numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ingredients TO authenticated;
GRANT ALL ON public.ingredients TO service_role;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "Staff can read ingredients" ON public.ingredients FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can add ingredients" ON public.ingredients FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can change ingredients" ON public.ingredients FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can remove ingredients" ON public.ingredients FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.menu_items (
  id text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Coffee' CHECK (category IN ('Coffee','Not coffee','Pastry')),
  price numeric NOT NULL DEFAULT 0,
  image text,
  online boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.menu_items TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.menu_items TO authenticated;
GRANT ALL ON public.menu_items TO service_role;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "Anyone can read the website menu" ON public.menu_items FOR SELECT TO anon USING (online);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can read the menu" ON public.menu_items FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can add menu items" ON public.menu_items FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can change menu items" ON public.menu_items FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can remove menu items" ON public.menu_items FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.recipe_lines (
  menu_item_id text NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  ingredient_id text NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  qty numeric NOT NULL DEFAULT 0,
  PRIMARY KEY (menu_item_id, ingredient_id)
);
CREATE INDEX IF NOT EXISTS recipe_lines_ingredient_id_idx ON public.recipe_lines (ingredient_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recipe_lines TO authenticated;
GRANT ALL ON public.recipe_lines TO service_role;
ALTER TABLE public.recipe_lines ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "Staff can read recipes" ON public.recipe_lines FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can add recipe lines" ON public.recipe_lines FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can change recipe lines" ON public.recipe_lines FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can remove recipe lines" ON public.recipe_lines FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START 1001;
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number integer NOT NULL DEFAULT nextval('public.order_number_seq'),
  placed_at timestamptz NOT NULL DEFAULT now(),
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  total numeric NOT NULL DEFAULT 0,
  payment text NOT NULL DEFAULT 'Cash' CHECK (payment IN ('Cash','GCash','Card')),
  source text NOT NULL DEFAULT 'counter' CHECK (source IN ('counter','online')),
  status text NOT NULL DEFAULT 'done' CHECK (status IN ('new','preparing','ready','done')),
  customer_name text,
  customer_phone text
);
CREATE INDEX IF NOT EXISTS orders_placed_at_idx ON public.orders (placed_at DESC);
GRANT USAGE ON SEQUENCE public.order_number_seq TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "Staff can read orders" ON public.orders FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can add orders" ON public.orders FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can change orders" ON public.orders FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff can remove orders" ON public.orders FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.use_stock(order_lines jsonb) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  UPDATE public.ingredients i
  SET stock = greatest(0, i.stock - u.used)
  FROM (
    SELECT r.ingredient_id, sum(r.qty * (l->>'qty')::numeric) AS used
    FROM jsonb_array_elements(order_lines) l
    JOIN public.recipe_lines r ON r.menu_item_id = l->>'itemId'
    GROUP BY r.ingredient_id
  ) u
  WHERE i.id = u.ingredient_id;
$$;
REVOKE EXECUTE ON FUNCTION public.use_stock(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.use_stock(jsonb) TO authenticated, service_role;

INSERT INTO public.cafe_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.ingredients (id, name, unit, pack_size, pack_cost, stock, low_at) VALUES
  ('beans', 'Espresso beans', 'g', 1000, 850, 2400, 500),
  ('milk', 'Fresh milk', 'ml', 1000, 98, 9000, 3000),
  ('condensed', 'Condensed milk', 'ml', 300, 62, 1500, 600),
  ('ube', 'Ube syrup', 'ml', 750, 320, 440, 500),
  ('caramel', 'Caramel sauce', 'ml', 1000, 410, 1800, 400),
  ('matcha', 'Matcha powder', 'g', 100, 480, 64, 30),
  ('hotcup', 'Hot cups, 12 oz', 'pc', 50, 175, 140, 50),
  ('coldcup', 'Cold cups, 16 oz', 'pc', 50, 160, 35, 50),
  ('ensaymada', 'Ensaymada', 'pc', 12, 420, 9, 4),
  ('bananabread', 'Banana bread slices', 'pc', 10, 380, 6, 3),
  ('cookie', 'Chocolate cookies', 'pc', 12, 360, 2, 4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.menu_items (id, name, category, price, image, online, sort) VALUES
  ('spanish-latte', 'Spanish Latte', 'Coffee', 150, 'spanish-latte', true, 1),
  ('americano', 'Americano', 'Coffee', 110, 'americano', true, 2),
  ('caramel-macchiato', 'Iced Caramel Macchiato', 'Coffee', 170, 'caramel-macchiato', true, 3),
  ('ube-latte', 'Iced Ube Latte', 'Not coffee', 125, 'ube-latte', true, 4),
  ('matcha-latte', 'Iced Matcha Latte', 'Not coffee', 180, 'matcha-latte', true, 5),
  ('ensaymada', 'Ensaymada', 'Pastry', 85, 'ensaymada', true, 6),
  ('banana-bread', 'Banana Bread', 'Pastry', 95, 'banana-bread', false, 7),
  ('choc-cookie', 'Chocolate Cookie', 'Pastry', 75, 'choc-cookie', true, 8)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.recipe_lines (menu_item_id, ingredient_id, qty) VALUES
  ('spanish-latte', 'beans', 18), ('spanish-latte', 'milk', 180), ('spanish-latte', 'condensed', 30), ('spanish-latte', 'hotcup', 1),
  ('americano', 'beans', 18), ('americano', 'hotcup', 1),
  ('caramel-macchiato', 'beans', 18), ('caramel-macchiato', 'milk', 200), ('caramel-macchiato', 'caramel', 25), ('caramel-macchiato', 'coldcup', 1),
  ('ube-latte', 'milk', 200), ('ube-latte', 'ube', 40), ('ube-latte', 'coldcup', 1),
  ('matcha-latte', 'matcha', 4), ('matcha-latte', 'milk', 220), ('matcha-latte', 'coldcup', 1),
  ('ensaymada', 'ensaymada', 1),
  ('banana-bread', 'bananabread', 1),
  ('choc-cookie', 'cookie', 1)
ON CONFLICT (menu_item_id, ingredient_id) DO NOTHING;
`;
