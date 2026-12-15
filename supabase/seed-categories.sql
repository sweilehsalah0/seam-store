insert into public.categories(name, slug, sort_order, active) values
  ('الإكسسوارات', 'accessories', 1, true),
  ('المكملات الغذائية', 'supplements', 2, true),
  ('مستحضرات التجميل', 'cosmetics', 3, true),
  ('الملابس والأحذية', 'fashion', 4, true),
  ('المصاحف', 'mushafs', 5, true)
on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order, active = true;
