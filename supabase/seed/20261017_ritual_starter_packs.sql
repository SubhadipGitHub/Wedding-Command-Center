-- Ritual starter packs (run after 20261017_rituals_and_tasks.sql)
-- ------------------------------------------------------------------
-- Starting points, not scripture. Customs differ by family, community and
-- region; an app administrator reviews and edits these in the deck (Admin →
-- Templates), and each wedding can drop, add or reschedule anything after
-- applying them.
--
-- day_offset is relative to the wedding day (0); due offsets are relative to
-- the ritual's own date. Times are IST and only defaults.
--
-- Safe to re-run: a tradition, ritual or task that already exists (same
-- tradition and slug / same ritual and title) is left as it is, including any
-- edits an app administrator has made since.

begin;

create function pg_temp.trad(p_id text, p_religion text, p_region text, p_name text, p_desc text, p_sort int)
returns void language sql as $f$
  insert into public.ritual_traditions (id, religion, region, name, description, sort_order)
  values (p_id, p_religion, p_region, p_name, p_desc, p_sort)
  on conflict (id) do nothing;
$f$;

create function pg_temp.rit(p_trad text, p_slug text, p_name text, p_desc text, p_day int, p_start time,
                            p_minutes int, p_side text, p_private boolean, p_dress text, p_sort int)
returns void language sql as $f$
  insert into public.ritual_templates (tradition_id, slug, name, description, day_offset, default_start,
                                       duration_min, side, is_private, dress_code_hint, sort_order)
  values (p_trad, p_slug, p_name, p_desc, p_day, p_start, p_minutes, p_side, p_private, p_dress, p_sort)
  on conflict (tradition_id, slug) do nothing;
$f$;

-- p_ritual null = work for the whole tradition.
create function pg_temp.task(p_trad text, p_ritual text, p_title text, p_cat text, p_due int,
                             p_role text, p_priority text, p_checklist jsonb default '[]')
returns void language plpgsql as $f$
declare v_rit uuid;
begin
  if p_ritual is not null then
    select id into v_rit from public.ritual_templates where tradition_id = p_trad and slug = p_ritual;
    if v_rit is null then raise exception 'seed: no ritual % in %', p_ritual, p_trad; end if;
  end if;
  insert into public.task_templates (tradition_id, ritual_template_id, title, category, due_offset_days,
                                     default_role, priority, checklist)
  select p_trad, v_rit, p_title, p_cat, p_due, p_role, p_priority, p_checklist
   where not exists (select 1 from public.task_templates t
                      where t.tradition_id = p_trad and t.ritual_template_id is not distinct from v_rit and t.title = p_title);
end $f$;

-- The same few jobs every guest-facing function needs.
create function pg_temp.hosting(p_trad text, p_ritual text, p_caterer boolean default true)
returns void language plpgsql as $f$
begin
  perform pg_temp.task(p_trad, p_ritual, 'Confirm venue, timing and setup', 'venue', -14, 'editor', 'high');
  perform pg_temp.task(p_trad, p_ritual, 'Decor and flowers ready', 'decor', -10, 'editor', 'normal',
                       '["Theme and colours agreed","Flowers ordered","Seating and stage"]');
  if p_caterer then
    perform pg_temp.task(p_trad, p_ritual, 'Give the caterer a final headcount', 'food', -3, 'editor', 'high');
  end if;
  perform pg_temp.task(p_trad, p_ritual, 'Photographer briefed with the must-have shots', 'photo', -5, 'editor', 'normal');
  perform pg_temp.task(p_trad, p_ritual, 'On the day: venue check an hour before', 'logistics', 0, 'coordinator', 'normal',
                       '["Sound and lights","Seating","Ritual items laid out","Water and snacks for elders"]');
end $f$;

-- ===================== HINDU: BENGALI =============================================
select pg_temp.trad('hindu-bengali', 'hindu', 'Bengali', 'Hindu: Bengali',
  'Aashirbaad, Aiburobhat, Gaye Holud, Biye, Bidaay, Bou Bhaat.', 10);
select pg_temp.rit('hindu-bengali', 'aashirbaad', 'Aashirbaad', 'Elders of each family bless the bride and groom with dhaan-durba.', -7, '11:00', 120, 'both', false, 'Traditional', 10);
select pg_temp.rit('hindu-bengali', 'aiburobhat', 'Aiburobhat', 'The last feast hosted for the bride and groom before the wedding.', -2, '13:00', 180, 'both', false, 'Traditional', 20);
select pg_temp.rit('hindu-bengali', 'dodhi-mangal', 'Dodhi Mangal', 'Before dawn, married women feed the bride and groom curd and chira.', 0, '05:00', 45, 'both', true, null, 30);
select pg_temp.rit('hindu-bengali', 'gaye-holud', 'Gaye Holud', 'Turmeric from the groom''s home reaches the bride''s, with the tattwa trays.', 0, '09:00', 120, 'both', false, 'Yellow', 40);
select pg_temp.rit('hindu-bengali', 'biye', 'Biye', 'Saat paak, Shubho Drishti, Mala Badal, Sampradan, Sindoor Daan.', 0, '19:00', 240, 'both', false, 'Benarasi, dhuti-panjabi', 50);
select pg_temp.rit('hindu-bengali', 'bashor', 'Bashor Raat', 'The couple stays up with family through the wedding night.', 0, '23:30', 300, 'both', true, null, 60);
select pg_temp.rit('hindu-bengali', 'bidaay', 'Bidaay', 'Kanakanjali; the bride leaves for her new home.', 1, '10:00', 90, 'bride', false, 'Traditional', 70);
select pg_temp.rit('hindu-bengali', 'bou-bhaat', 'Bou Bhaat', 'The bride serves rice to the groom''s family; the groom''s reception.', 3, '19:30', 240, 'groom', false, 'Festive', 80);

select pg_temp.task('hindu-bengali', null, 'Book the purohit for every ritual', 'priest', -60, 'owner', 'high');
select pg_temp.task('hindu-bengali', null, 'Check auspicious dates and lagna in the panjika', 'priest', -90, 'owner', 'high');
select pg_temp.task('hindu-bengali', null, 'Order wedding cards (biye-r card)', 'invites', -45, 'editor', 'high');
select pg_temp.task('hindu-bengali', null, 'Topor, mukut and shola decorations', 'attire', -21, 'editor', 'normal');
select pg_temp.task('hindu-bengali', null, 'Shankha-pola and loha for the bride', 'attire', -21, 'editor', 'normal');
select pg_temp.task('hindu-bengali', 'aashirbaad', 'Dhaan-durba, sandalwood and gifts for blessing', 'samagri', -3, 'editor', 'normal', '["Dhaan-durba","Chandan","Gold or silver gift","Sweets"]');
select pg_temp.task('hindu-bengali', 'aiburobhat', 'Plan the Aiburobhat menu', 'food', -10, 'editor', 'normal', '["Bhaat","Shukto","Fish head (muri ghonto)","Payesh","Mishti"]');
select pg_temp.task('hindu-bengali', 'dodhi-mangal', 'Curd, chira and banana ready the night before', 'samagri', -1, 'coordinator', 'normal');
select pg_temp.task('hindu-bengali', 'gaye-holud', 'Prepare the tattwa trays', 'samagri', -3, 'editor', 'high', '["Turmeric","Saree","Fish (rui) dressed","Sweets","Cosmetics","Fruits"]');
select pg_temp.task('hindu-bengali', 'gaye-holud', 'Send turmeric and tattwa from the groom''s home', 'logistics', 0, 'coordinator', 'high');
select pg_temp.task('hindu-bengali', 'biye', 'Biye samagri list for the purohit', 'samagri', -7, 'editor', 'high', '["Pidi (wooden seat)","Paan leaves for Shubho Drishti","Garlands for Mala Badal","Sindoor","Ghee, dhoop, prodip","Conch"]');
select pg_temp.task('hindu-bengali', 'biye', 'Barjatri welcome and seating for the groom''s party', 'guests', -3, 'editor', 'high');
select pg_temp.hosting('hindu-bengali', 'biye');
select pg_temp.task('hindu-bengali', 'bashor', 'Bashor room arranged', 'logistics', 0, 'coordinator', 'normal');
select pg_temp.task('hindu-bengali', 'bidaay', 'Rice and paddy for Kanakanjali; car decorated', 'logistics', -1, 'coordinator', 'normal');
select pg_temp.task('hindu-bengali', 'bou-bhaat', 'Bou Bhaat reception venue and menu', 'venue', -30, 'owner', 'high');
select pg_temp.hosting('hindu-bengali', 'bou-bhaat');

-- ===================== HINDU: NORTH INDIAN / PUNJABI ==================================
select pg_temp.trad('hindu-north', 'hindu', 'North Indian / Punjabi', 'Hindu: North Indian / Punjabi',
  'Roka, Sagai, Mehendi, Sangeet, Haldi, Baraat, Pheras, Vidaai, Reception.', 20);
select pg_temp.rit('hindu-north', 'roka', 'Roka', 'The families formally agree to the match.', -60, '12:00', 120, 'both', true, null, 10);
select pg_temp.rit('hindu-north', 'sagai', 'Sagai', 'Engagement and exchange of rings.', -30, '19:00', 180, 'both', false, 'Festive', 20);
select pg_temp.rit('hindu-north', 'mehendi', 'Mehendi', 'Henna for the bride and the women of the family.', -2, '15:00', 240, 'bride', false, 'Green / bright', 30);
select pg_temp.rit('hindu-north', 'haldi', 'Haldi', 'Turmeric paste applied by family for luck and glow.', -1, '10:00', 120, 'both', false, 'Yellow', 40);
select pg_temp.rit('hindu-north', 'sangeet', 'Sangeet', 'Music, dance performances and a party for both families.', -1, '19:00', 240, 'both', false, 'Indo-western', 50);
select pg_temp.rit('hindu-north', 'chooda', 'Chooda', 'The bride''s maternal uncle gives her the red-and-white bangles.', 0, '08:00', 60, 'bride', true, null, 60);
select pg_temp.rit('hindu-north', 'baraat', 'Baraat', 'The groom''s procession arrives, with music and dancing.', 0, '19:00', 60, 'groom', false, 'Sherwani / festive', 70);
select pg_temp.rit('hindu-north', 'jaimala', 'Jaimala', 'Exchange of garlands on stage.', 0, '20:15', 45, 'both', false, null, 80);
select pg_temp.rit('hindu-north', 'pheras', 'Pheras', 'Kanyadaan and seven rounds around the sacred fire.', 0, '22:30', 150, 'both', false, 'Lehenga, sherwani', 90);
select pg_temp.rit('hindu-north', 'vidaai', 'Vidaai', 'The bride''s farewell.', 1, '05:00', 45, 'bride', false, null, 100);
select pg_temp.rit('hindu-north', 'reception', 'Reception', 'Dinner and celebration hosted for friends and family.', 2, '19:30', 240, 'both', false, 'Evening formal', 110);

select pg_temp.task('hindu-north', null, 'Book the pandit and fix the muhurat', 'priest', -60, 'owner', 'high');
select pg_temp.task('hindu-north', null, 'Order wedding cards', 'invites', -45, 'editor', 'high');
select pg_temp.task('hindu-north', null, 'Wedding outfits final fitting', 'attire', -14, 'editor', 'high');
select pg_temp.task('hindu-north', 'roka', 'Shagun gifts, dry fruits and sweets', 'samagri', -3, 'editor', 'normal');
select pg_temp.task('hindu-north', 'sagai', 'Rings sized and collected', 'attire', -7, 'owner', 'high');
select pg_temp.hosting('hindu-north', 'sagai');
select pg_temp.task('hindu-north', 'mehendi', 'Book mehendi artists (bride and guests)', 'vendors', -30, 'editor', 'high');
select pg_temp.hosting('hindu-north', 'mehendi');
select pg_temp.task('hindu-north', 'haldi', 'Haldi paste, flowers and white outfits ready', 'samagri', -2, 'coordinator', 'normal', '["Turmeric, besan, rose water","Marigold petals","Old clothes or yellow outfits"]');
select pg_temp.task('hindu-north', 'sangeet', 'DJ / band and sound', 'vendors', -30, 'editor', 'high');
select pg_temp.task('hindu-north', 'sangeet', 'Performance list and rehearsals', 'entertainment', -10, 'editor', 'normal');
select pg_temp.hosting('hindu-north', 'sangeet');
select pg_temp.task('hindu-north', 'chooda', 'Chooda and kaleeras collected', 'attire', -7, 'editor', 'high');
select pg_temp.task('hindu-north', 'baraat', 'Ghodi / car, dhol and band booked', 'vendors', -30, 'editor', 'high');
select pg_temp.task('hindu-north', 'baraat', 'Milni gifts for both families', 'samagri', -5, 'editor', 'normal');
select pg_temp.task('hindu-north', 'jaimala', 'Varmala garlands ordered', 'samagri', -3, 'editor', 'normal');
select pg_temp.task('hindu-north', 'pheras', 'Mandap and havan samagri', 'samagri', -5, 'editor', 'high', '["Havan kund","Ghee, samidha","Rice, kumkum, haldi","Mangalsutra","Sindoor"]');
select pg_temp.hosting('hindu-north', 'pheras');
select pg_temp.task('hindu-north', 'vidaai', 'Doli car decorated; rice and coins for the farewell', 'logistics', -1, 'coordinator', 'normal');
select pg_temp.task('hindu-north', 'reception', 'Reception venue booked', 'venue', -60, 'owner', 'high');
select pg_temp.hosting('hindu-north', 'reception');

-- ===================== HINDU: SOUTH INDIAN ===========================================
select pg_temp.trad('hindu-south', 'hindu', 'South Indian (Tamil / Telugu)', 'Hindu: South Indian',
  'Nischayathartham, Pandal Kaal, Nalangu, Kashi Yatra, Oonjal, Muhurtham, Reception.', 30);
select pg_temp.rit('hindu-south', 'nischayathartham', 'Nischayathartham', 'Formal engagement; the lagna patrika is read.', -30, '10:00', 180, 'both', false, 'Silk', 10);
select pg_temp.rit('hindu-south', 'pandal-kaal', 'Pandal Kaal', 'The muhurtha kaal pole is set up and worshipped.', -1, '07:00', 60, 'both', true, null, 20);
select pg_temp.rit('hindu-south', 'nalangu', 'Nalangu', 'Playful games between the bride and groom.', -1, '17:00', 120, 'both', false, null, 30);
select pg_temp.rit('hindu-south', 'reception', 'Reception', 'Evening reception, often held the day before.', -1, '19:00', 240, 'both', false, 'Formal', 40);
select pg_temp.rit('hindu-south', 'kashi-yatra', 'Kashi Yatra', 'The groom sets off for Kashi and is persuaded back by the bride''s father.', 0, '06:00', 45, 'groom', false, 'Veshti, angavastram', 50);
select pg_temp.rit('hindu-south', 'oonjal', 'Oonjal', 'The couple on a swing, with coloured rice balls and songs.', 0, '07:00', 45, 'both', false, null, 60);
select pg_temp.rit('hindu-south', 'muhurtham', 'Muhurtham', 'Kanyadaanam, Mangalya Dharanam and Saptapadi.', 0, '08:00', 150, 'both', false, 'Kanjeevaram silk', 70);

select pg_temp.task('hindu-south', null, 'Fix the muhurtham with the family priest', 'priest', -90, 'owner', 'high');
select pg_temp.task('hindu-south', null, 'Order wedding invitations', 'invites', -45, 'editor', 'high');
select pg_temp.task('hindu-south', null, 'Kanjeevaram sarees and veshtis', 'attire', -30, 'editor', 'high');
select pg_temp.task('hindu-south', 'nischayathartham', 'Lagna patrika and engagement trays', 'samagri', -5, 'editor', 'normal');
select pg_temp.task('hindu-south', 'pandal-kaal', 'Bamboo pole and banana-stem decorations', 'decor', -3, 'coordinator', 'normal');
select pg_temp.task('hindu-south', 'nalangu', 'Coconuts, papads and games ready', 'samagri', -2, 'coordinator', 'low');
select pg_temp.task('hindu-south', 'reception', 'Reception stage, music and dinner', 'venue', -30, 'owner', 'high');
select pg_temp.hosting('hindu-south', 'reception');
select pg_temp.task('hindu-south', 'kashi-yatra', 'Umbrella, fan, walking stick and book for the groom', 'samagri', -2, 'coordinator', 'normal');
select pg_temp.task('hindu-south', 'oonjal', 'Swing and coloured rice balls', 'samagri', -2, 'coordinator', 'normal');
select pg_temp.task('hindu-south', 'muhurtham', 'Thaali / mangalsutra and toe rings', 'attire', -10, 'owner', 'high');
select pg_temp.task('hindu-south', 'muhurtham', 'Nadaswaram and thavil booked', 'vendors', -30, 'editor', 'high');
select pg_temp.task('hindu-south', 'muhurtham', 'Banana-leaf wedding breakfast', 'food', -5, 'editor', 'high');
select pg_temp.hosting('hindu-south', 'muhurtham', false);

-- ===================== HINDU: MARATHI =================================================
select pg_temp.trad('hindu-marathi', 'hindu', 'Marathi', 'Hindu: Marathi',
  'Sakhar Puda, Kelvan, Halad, Simant Pujan, Antarpat and Mangalashtak, Saptapadi, Varat.', 40);
select pg_temp.rit('hindu-marathi', 'sakhar-puda', 'Sakhar Puda', 'Engagement; the bride receives sugar and a saree.', -30, '18:00', 180, 'both', false, 'Festive', 10);
select pg_temp.rit('hindu-marathi', 'kelvan', 'Kelvan', 'Families host each other''s households for a meal.', -7, '13:00', 180, 'both', false, null, 20);
select pg_temp.rit('hindu-marathi', 'halad', 'Halad Chadavne', 'Turmeric applied by family.', -1, '10:00', 120, 'both', false, 'Yellow', 30);
select pg_temp.rit('hindu-marathi', 'simant-pujan', 'Simant Pujan', 'The bride''s family welcomes the groom.', 0, '09:00', 60, 'groom', false, null, 40);
select pg_temp.rit('hindu-marathi', 'lagna', 'Lagna (Antarpat, Mangalashtak, Saptapadi)', 'Antarpat lifted after the Mangalashtak; Kanyadaan and Saptapadi.', 0, '12:30', 180, 'both', false, 'Nauvari, pheta', 50);
select pg_temp.rit('hindu-marathi', 'varat', 'Varat', 'The couple''s procession to the groom''s home.', 0, '18:00', 120, 'both', false, null, 60);
select pg_temp.rit('hindu-marathi', 'reception', 'Reception', 'Evening reception.', 1, '19:30', 240, 'both', false, 'Formal', 70);

select pg_temp.task('hindu-marathi', null, 'Fix the muhurta with the guruji', 'priest', -90, 'owner', 'high');
select pg_temp.task('hindu-marathi', null, 'Order lagna patrika (invitation cards)', 'invites', -45, 'editor', 'high');
select pg_temp.task('hindu-marathi', 'sakhar-puda', 'Sugar cone, saree and rings', 'samagri', -5, 'editor', 'normal');
select pg_temp.task('hindu-marathi', 'kelvan', 'Menu and invitations for Kelvan', 'food', -10, 'editor', 'normal');
select pg_temp.task('hindu-marathi', 'halad', 'Turmeric, mango leaves and outfits', 'samagri', -2, 'coordinator', 'normal');
select pg_temp.task('hindu-marathi', 'simant-pujan', 'Puja thali and gifts for the groom''s party', 'samagri', -3, 'editor', 'normal');
select pg_temp.task('hindu-marathi', 'lagna', 'Antarpat cloth, mundavalya and akshata', 'samagri', -5, 'editor', 'high', '["Antarpat cloth","Mundavalya for both","Akshata (rice)","Mangalsutra","Green bangles"]');
select pg_temp.task('hindu-marathi', 'lagna', 'Mangalashtak singers', 'vendors', -21, 'editor', 'normal');
select pg_temp.hosting('hindu-marathi', 'lagna');
select pg_temp.task('hindu-marathi', 'varat', 'Car and band for the Varat', 'vendors', -14, 'editor', 'normal');
select pg_temp.task('hindu-marathi', 'reception', 'Reception venue booked', 'venue', -60, 'owner', 'high');
select pg_temp.hosting('hindu-marathi', 'reception');

-- ===================== HINDU: GUJARATI ================================================
select pg_temp.trad('hindu-gujarati', 'hindu', 'Gujarati', 'Hindu: Gujarati',
  'Chandlo Matli, Ganesh Sthapana, Mandap Muhurat, Pithi, Garba, Jaan, Hast Milap, Pheras, Vidaai.', 50);
select pg_temp.rit('hindu-gujarati', 'chandlo-matli', 'Chandlo Matli', 'Engagement; the bride''s father applies a tilak to the groom.', -45, '18:00', 120, 'both', false, null, 10);
select pg_temp.rit('hindu-gujarati', 'ganesh-sthapana', 'Ganesh Sthapana and Mandap Muhurat', 'Ganesh puja and the mandap blessed.', -2, '09:00', 120, 'both', true, null, 20);
select pg_temp.rit('hindu-gujarati', 'mehendi', 'Mehendi', 'Henna for the bride and family.', -2, '16:00', 240, 'bride', false, null, 30);
select pg_temp.rit('hindu-gujarati', 'pithi', 'Pithi', 'Turmeric and sandalwood paste.', -1, '10:00', 120, 'both', false, 'Yellow', 40);
select pg_temp.rit('hindu-gujarati', 'garba', 'Garba / Sangeet Sandhya', 'Garba and dandiya night.', -1, '20:00', 240, 'both', false, 'Chaniya choli, kediyu', 50);
select pg_temp.rit('hindu-gujarati', 'jaan', 'Jaan and Ponkhvu', 'The groom''s party arrives and is welcomed by the bride''s mother.', 0, '18:00', 60, 'groom', false, null, 60);
select pg_temp.rit('hindu-gujarati', 'hast-milap', 'Hast Milap and Pheras', 'Kanyadaan, hast milap and the mangal pheras.', 0, '19:30', 180, 'both', false, 'Panetar, sherwani', 70);
select pg_temp.rit('hindu-gujarati', 'vidaai', 'Vidaai', 'The bride''s farewell.', 0, '23:30', 45, 'bride', false, null, 80);
select pg_temp.rit('hindu-gujarati', 'reception', 'Reception', 'Evening reception.', 1, '19:30', 240, 'both', false, 'Formal', 90);

select pg_temp.task('hindu-gujarati', null, 'Fix the muhurat with the maharaj', 'priest', -90, 'owner', 'high');
select pg_temp.task('hindu-gujarati', null, 'Order kankotri (invitation cards)', 'invites', -45, 'editor', 'high');
select pg_temp.task('hindu-gujarati', 'chandlo-matli', 'Matli (pot of sweets) and gifts', 'samagri', -3, 'editor', 'normal');
select pg_temp.task('hindu-gujarati', 'ganesh-sthapana', 'Puja samagri and mandap muhurat items', 'samagri', -5, 'editor', 'normal');
select pg_temp.task('hindu-gujarati', 'mehendi', 'Book mehendi artists', 'vendors', -30, 'editor', 'high');
select pg_temp.task('hindu-gujarati', 'pithi', 'Pithi paste and outfits', 'samagri', -2, 'coordinator', 'normal');
select pg_temp.task('hindu-gujarati', 'garba', 'Garba band / DJ and dandiyas', 'vendors', -30, 'editor', 'high');
select pg_temp.hosting('hindu-gujarati', 'garba');
select pg_temp.task('hindu-gujarati', 'jaan', 'Ponkhvu thali for the groom''s welcome', 'samagri', -2, 'coordinator', 'normal');
select pg_temp.task('hindu-gujarati', 'hast-milap', 'Mandap and havan samagri', 'samagri', -5, 'editor', 'high');
select pg_temp.hosting('hindu-gujarati', 'hast-milap');
select pg_temp.task('hindu-gujarati', 'reception', 'Reception venue booked', 'venue', -60, 'owner', 'high');
select pg_temp.hosting('hindu-gujarati', 'reception');

-- ===================== MUSLIM =========================================================
select pg_temp.trad('muslim', 'muslim', null, 'Muslim',
  'Mangni, Manjha, Mehendi, Nikah, Rukhsati, Walima.', 60);
select pg_temp.rit('muslim', 'mangni', 'Mangni', 'Engagement; rings exchanged between the families.', -45, '19:00', 180, 'both', false, null, 10);
select pg_temp.rit('muslim', 'manjha', 'Manjha / Ubtan', 'Turmeric paste applied to the bride (and groom).', -2, '17:00', 120, 'both', false, 'Yellow', 20);
select pg_temp.rit('muslim', 'mehendi', 'Mehendi', 'Henna night for the bride and the women of the family.', -1, '18:00', 240, 'bride', false, 'Green', 30);
select pg_temp.rit('muslim', 'nikah', 'Nikah', 'Ijab-o-qubool before the qazi and witnesses; the nikahnama is signed.', 0, '16:00', 120, 'both', false, 'Sherwani, lehenga / sharara', 40);
select pg_temp.rit('muslim', 'rukhsati', 'Rukhsati', 'The bride leaves her parents'' home.', 0, '21:00', 60, 'bride', false, null, 50);
select pg_temp.rit('muslim', 'walima', 'Walima', 'The groom''s family hosts the wedding feast.', 1, '20:00', 240, 'groom', false, 'Formal', 60);

select pg_temp.task('muslim', null, 'Book the qazi and fix the Nikah time', 'priest', -45, 'owner', 'high');
select pg_temp.task('muslim', null, 'Order wedding cards', 'invites', -45, 'editor', 'high');
select pg_temp.task('muslim', 'mangni', 'Rings and gifts for the bride''s family', 'samagri', -7, 'owner', 'normal');
select pg_temp.task('muslim', 'manjha', 'Ubtan paste and yellow outfits', 'samagri', -2, 'coordinator', 'normal');
select pg_temp.task('muslim', 'mehendi', 'Book mehendi artists', 'vendors', -30, 'editor', 'high');
select pg_temp.hosting('muslim', 'mehendi');
select pg_temp.task('muslim', 'nikah', 'Agree the mahr and prepare the nikahnama', 'paperwork', -14, 'owner', 'high', '["Mahr amount agreed","Two adult witnesses confirmed","ID proofs","Nikahnama copies"]');
select pg_temp.task('muslim', 'nikah', 'Arrange the wakil and witnesses', 'paperwork', -7, 'owner', 'high');
select pg_temp.task('muslim', 'nikah', 'Dates, mishri and chhuhare for distribution', 'samagri', -2, 'coordinator', 'normal');
select pg_temp.hosting('muslim', 'nikah');
select pg_temp.task('muslim', 'rukhsati', 'Car decorated for the Rukhsati', 'logistics', -1, 'coordinator', 'normal');
select pg_temp.task('muslim', 'walima', 'Walima venue and menu', 'venue', -45, 'owner', 'high');
select pg_temp.hosting('muslim', 'walima');
select pg_temp.task('muslim', null, 'Register the marriage', 'paperwork', 14, 'owner', 'normal');

-- ===================== CHRISTIAN ======================================================
select pg_temp.trad('christian', 'christian', null, 'Christian',
  'Engagement, Bridal shower, Rehearsal dinner, Church ceremony, Reception.', 70);
select pg_temp.rit('christian', 'engagement', 'Engagement', 'Rings exchanged, often with a blessing.', -60, '18:00', 180, 'both', false, null, 10);
select pg_temp.rit('christian', 'bridal-shower', 'Bridal shower', 'Gifts and games hosted by the bride''s friends.', -14, '16:00', 180, 'bride', false, null, 20);
select pg_temp.rit('christian', 'rehearsal', 'Rehearsal and rehearsal dinner', 'Run-through at the church, then dinner for the wedding party.', -1, '17:00', 240, 'both', true, null, 30);
select pg_temp.rit('christian', 'church', 'Church ceremony', 'Vows, rings and the blessing.', 0, '11:00', 90, 'both', false, 'Gown, suit', 40);
select pg_temp.rit('christian', 'reception', 'Reception', 'Toasts, first dance, cake and dinner.', 0, '19:00', 300, 'both', false, 'Formal', 50);

select pg_temp.task('christian', null, 'Book the church and the officiant', 'venue', -120, 'owner', 'high');
select pg_temp.task('christian', null, 'Pre-marriage course and banns / notice of marriage', 'paperwork', -60, 'owner', 'high');
select pg_temp.task('christian', null, 'Order invitations and RSVP cards', 'invites', -60, 'editor', 'high');
select pg_temp.task('christian', 'engagement', 'Rings and engagement venue', 'venue', -21, 'owner', 'normal');
select pg_temp.task('christian', 'bridal-shower', 'Shower host, venue and games', 'entertainment', -21, 'editor', 'low');
select pg_temp.task('christian', 'rehearsal', 'Rehearsal time confirmed with the church', 'venue', -14, 'editor', 'normal');
select pg_temp.task('christian', 'church', 'Readings, hymns and order of service', 'ceremony', -21, 'owner', 'high', '["Readings chosen","Hymns chosen","Organist / choir","Order of service printed"]');
select pg_temp.task('christian', 'church', 'Gown and suit final fitting', 'attire', -14, 'editor', 'high');
select pg_temp.task('christian', 'church', 'Flowers: bouquet, buttonholes, church', 'decor', -7, 'editor', 'normal');
select pg_temp.task('christian', 'reception', 'Wedding cake ordered', 'food', -30, 'editor', 'high');
select pg_temp.task('christian', 'reception', 'Toasts and first dance song', 'entertainment', -10, 'editor', 'normal');
select pg_temp.hosting('christian', 'reception');
select pg_temp.task('christian', null, 'Marriage certificate registered', 'paperwork', 14, 'owner', 'normal');

-- ===================== SIKH ===========================================================
select pg_temp.trad('sikh', 'sikh', null, 'Sikh',
  'Roka, Kurmai, Maiyan, Chooda, Milni, Anand Karaj, Doli, Reception.', 80);
select pg_temp.rit('sikh', 'roka', 'Roka', 'The families agree to the match, often with an ardas.', -60, '12:00', 120, 'both', true, null, 10);
select pg_temp.rit('sikh', 'kurmai', 'Kurmai', 'Engagement at the gurdwara or at home.', -30, '11:00', 120, 'both', false, null, 20);
select pg_temp.rit('sikh', 'maiyan', 'Maiyan', 'Vatna (turmeric paste) applied to the bride and groom.', -2, '10:00', 120, 'both', false, 'Old clothes / yellow', 30);
select pg_temp.rit('sikh', 'jaggo', 'Jaggo', 'Night procession with the decorated pot of lamps.', -1, '21:00', 180, 'both', false, null, 40);
select pg_temp.rit('sikh', 'chooda', 'Chooda and Kaleeras', 'The bride''s maternal uncle gives the chooda; kaleeras tied.', 0, '06:00', 60, 'bride', true, null, 50);
select pg_temp.rit('sikh', 'milni', 'Milni', 'Relatives of the two families meet and exchange gifts.', 0, '08:30', 45, 'both', false, null, 60);
select pg_temp.rit('sikh', 'anand-karaj', 'Anand Karaj', 'The four laavan around Sri Guru Granth Sahib.', 0, '10:00', 120, 'both', false, 'Heads covered', 70);
select pg_temp.rit('sikh', 'doli', 'Doli', 'The bride''s farewell.', 0, '15:00', 45, 'bride', false, null, 80);
select pg_temp.rit('sikh', 'reception', 'Reception', 'Evening reception.', 0, '19:30', 240, 'both', false, 'Formal', 90);

select pg_temp.task('sikh', null, 'Book the gurdwara and the granthi / ragis', 'venue', -60, 'owner', 'high');
select pg_temp.task('sikh', null, 'Order wedding cards', 'invites', -45, 'editor', 'high');
select pg_temp.task('sikh', 'roka', 'Shagun, dry fruits and mithai', 'samagri', -3, 'editor', 'normal');
select pg_temp.task('sikh', 'kurmai', 'Kara, ring and gifts for the groom', 'samagri', -5, 'editor', 'normal');
select pg_temp.task('sikh', 'maiyan', 'Vatna ingredients and outfits', 'samagri', -2, 'coordinator', 'normal');
select pg_temp.task('sikh', 'jaggo', 'Decorated gaggar with lamps; dhol booked', 'vendors', -14, 'editor', 'normal');
select pg_temp.task('sikh', 'chooda', 'Chooda and kaleeras collected', 'attire', -7, 'editor', 'high');
select pg_temp.task('sikh', 'milni', 'Milni gifts and garlands for each pair', 'samagri', -5, 'editor', 'normal');
select pg_temp.task('sikh', 'anand-karaj', 'Rumalla sahib and karah parshad arranged', 'samagri', -5, 'editor', 'high', '["Rumalla sahib","Karah parshad","Head coverings for guests","Shoe deposit arranged"]');
select pg_temp.task('sikh', 'anand-karaj', 'Langar for the guests', 'food', -7, 'editor', 'high');
select pg_temp.task('sikh', 'doli', 'Doli car decorated', 'logistics', -1, 'coordinator', 'normal');
select pg_temp.task('sikh', 'reception', 'Reception venue booked', 'venue', -60, 'owner', 'high');
select pg_temp.hosting('sikh', 'reception');

commit;
