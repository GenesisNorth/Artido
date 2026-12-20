-- =============================================================================
-- ART I DO · Seed data
-- Values the client has not supplied are left NULL (prices, Romeo's House
-- capacity, bank details, add-on prices). The site shows
-- clear placeholders and refuses bookings that depend on missing values.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
insert into public.settings (id, enquiries_email, instagram_url, phone, whatsapp, terms_md, cancellation_md, privacy_md)
values (
  1,
  'team@artidostudio.com',
  'https://www.instagram.com/forartido',
  '+234 911 715 9677',  -- studio line supplied by Art I Do (calls and WhatsApp)
  '2349117159677',
$md$
# Booking Terms

These terms apply to every standard booking with Art I Do. By ticking the box at checkout, you accept them on behalf of everyone in your booking.

## Your session
- Every session lasts **two and a half hours** and starts with the **30-minute Art I Do Universe icebreaker**.
- Please arrive **at least 10 minutes before** your session starts.
- Sessions **end on time at the two-and-a-half-hour mark**, even if guests arrive late.

## Booking types
- **The Duo** is for exactly **two guests**.
- **The Squad** is for exactly **four guests**, in the Splatter Room.
- **The Crew** is for groups of **6 to 12 guests**, for Figurine Painting.
- Groups larger than 12 and private events need an **approved quotation**. They can't be booked at an automatic price.

## Children
- Children are welcome. The organiser must tell us if anyone in the group is under 18.
- Under-18s can book **daytime sessions only**. Evening sessions are **18+**.
- **Sally's** in Ikoyi is **18+ at every session**.

## Holding your places and payment
- When you submit a booking, we hold your places for a short payment period (shown at checkout). Unpaid reservations expire and their places are released.
- Payment is by **bank transfer only**, to the account shown on your payment page. Use your booking reference as the narration.
- Your booking is **confirmed only after we verify your payment** in our bank account. Uploading a receipt does not confirm a booking on its own.

## Changes and refunds
- **Bank transfers are non-refundable.**
- You can **reschedule with at least 48 hours' notice**, because fresh platters are prepared for every session. Contact us to reschedule.

## Allergies and dietary needs
- Every guest, including the organiser, must tell us about allergies and dietary requirements **before attending**, by registering with the group code.
- We prepare food in line with each venue's confirmed menu and can't promise options beyond it.

## Safety
- Guests must follow studio safety instructions at all times, including in the Splatter Room.
- Aprons are provided. Paint can occasionally find clothes and shoes, so dress for fun.

## Contact
Questions about these terms: **team@artidostudio.com**.
$md$,
$md$
# Cancellation Policy

We prepare materials and fresh platters for every guest in every session, so our policy is simple.

## Refunds
- **Bank transfers are non-refundable.** Once a booking is paid, we don't issue refunds, including for guests who don't attend.

## Rescheduling
- You can **reschedule a confirmed booking with at least 48 hours' notice** before your session starts.
- Rescheduling depends on availability at your chosen studio, date and session.
- Requests made less than 48 hours before the session can't be rescheduled.
- To reschedule, contact us with your booking reference at **team@artidostudio.com** or on WhatsApp.

## Unpaid bookings
- Places are held for a short payment period. If payment isn't made in time, the reservation expires and the places are released. Nothing is owed.

## Late arrival
- Sessions end on time at the two-and-a-half-hour mark, even if guests arrive late. Late arrival isn't a cancellation and isn't refunded.

## If we need to cancel
- If Art I Do has to cancel a session, we'll contact you to reschedule at no cost or arrange a full refund of what you paid.

## Private events
- Private events follow the payment terms in your quotation.
$md$,
$md$
# Privacy Policy

Art I Do ("we") respects your privacy and handles personal data in line with the **Nigeria Data Protection Act 2023**. This policy explains what we collect, why, and how long we keep it.

## What we collect
- **Organisers:** full name, email address, WhatsApp number (optional), booking details, group allergies and dietary needs, the ages of any under-18s you tell us about (as free text, never dates of birth).
- **Guests:** full name, optional nickname, email address, age range, allergies and dietary requirements.
- **Payments:** your bank transfer reference and the receipt you upload. We never collect card details.
- **Private event enquiries:** the contact and event details you send us.
- **Website:** basic technical logs needed to run and secure the site.

## Why we collect it
- To take and manage your booking, verify your payment and send confirmations and reminders.
- To prepare the right materials, figurines and food for your group, and to keep guests with allergies safe.
- To reply to private event enquiries and send quotations.
- To meet our legal and accounting obligations.

We don't sell your data or use it for advertising.

## Who we share it with
Only the service providers we need to run the platform: our database and hosting providers, and our email provider. Allergy and dietary information is shared with the venue's kitchen team for your session only.

## How long we keep it
- **Allergy and dietary details** are removed 90 days after your session.
- **Booking and payment records** are kept for 6 years for tax and accounting purposes.
- **Private event enquiries** that don't become bookings are deleted after 12 months.

## Your rights
You can ask to see, correct or delete your personal data, or object to how we use it, by emailing **team@artidostudio.com**. We'll respond within 30 days. You can also complain to the Nigeria Data Protection Commission.

## Children
We collect only an age range for guests under 18, provided by the organiser or the guest, so we can prepare a suitable session.
$md$
);

-- ---------------------------------------------------------------------------
-- Session templates (Lagos time), 2.5 hours each. Daytime sessions open to under-18s.
-- ---------------------------------------------------------------------------
insert into public.session_templates (label, start_time, duration_min, open_to_under_18, sort_order) values
  ('12:00 PM – 2:30 PM', '12:00', 150, true,  1),
  ('3:00 PM – 5:30 PM',  '15:00', 150, true,  2),
  ('6:00 PM – 8:30 PM',  '18:00', 150, false, 3),
  ('9:00 PM – 11:30 PM', '21:00', 150, false, 4);

-- ---------------------------------------------------------------------------
-- Experiences
-- ---------------------------------------------------------------------------
insert into public.experiences (name, slug, short_desc, description, price_per_person, duration_min, inclusions, status, sort_order) values
(
  'Figurine Painting', 'figurine-painting',
  'Pick it. Paint it. Make it yours.',
  'Choose a figurine and turn it into your own personalised masterpiece. Minimalist, maximalist or just experimenting, there are no rules. Your figurine. Your colours. Your imagination.',
  100000,  -- per guest; Sally's has its own price (location_experiences)
  150,
  array[
    'Over 20 figurine designs to choose from',
    'More than 100 colours to explore',
    'The Art I Do Universe icebreaker and a character card',
    'Paints, brushes, materials and aprons provided',
    'Guidance from the Art I Do team throughout',
    'Food platters and drinks',
    'Your finished piece to take home',
    'A two-and-a-half-hour session'
  ],
  'active', 1
),
(
  'The Splatter Room', 'the-splatter-room',
  'Let loose. Get messy. Have fun.',
  'Sometimes creativity needs no rules at all. Suit up, experiment with colour and make art through movement, spontaneity and pure fun. Great for friends, birthdays, group outings and anyone who needs a little creative release. Come ready to make a mess. We''ll take care of the rest. Book it for 2 or 4 guests.',
  60000,
  150,
  array[
    'The Art I Do Universe icebreaker and a character card',
    'Full protective gear',
    'Paints and equipment',
    'Your splatter canvas to take home',
    'Help from the Art I Do team',
    'Food platters and drinks',
    'A two-and-a-half-hour session, for 2 or 4 guests'
  ],
  'active', 2
);

-- ---------------------------------------------------------------------------
-- Locations
-- ---------------------------------------------------------------------------
insert into public.locations (name, slug, tagline, address, area, status, default_capacity, adults_only, sort_order) values
  ('Romeo''s House', 'romeos-house', null,
   '7 Bishop Aboyade Cole St, Victoria Island, Lagos 106104', 'Victoria Island',
   'inactive', null, false,  -- closed (December 2026); kept so past bookings keep their venue
   1),
  ('Sally''s Fine Wines and Spirits', 'sallys-fine-wines-and-spirits', null,
   '15 Glover Rd, Ikoyi, Lagos 106104', 'Ikoyi',
   'active', 10, true, 2),  -- 18+ at every session
  ('Art I Do Studio', 'art-i-do-studio', 'Figurine Painting and the Splatter Room',
   '2 Dele Adedeji Street, Lekki Phase I, Lekki 106104, Lagos', 'Lekki Phase 1',
   'active', 12, false,  -- Figurine Painting; the Splatter Room has its own room of 5
   3);

insert into public.location_experiences (location_id, experience_id, price_per_person, capacity)
select l.id, e.id,
  case when l.slug = 'sallys-fine-wines-and-spirits' then 80000 end,  -- Sally's price per guest
  case when e.slug = 'the-splatter-room' then 5 end                   -- the Splatter Room's own room
from public.locations l
join public.experiences e on
  (l.slug in ('romeos-house', 'sallys-fine-wines-and-spirits', 'art-i-do-studio') and e.slug = 'figurine-painting')
  or (l.slug = 'art-i-do-studio' and e.slug = 'the-splatter-room');

-- ---------------------------------------------------------------------------
-- Booking types
-- ---------------------------------------------------------------------------
-- No group discounts. experience_ids limits a type to some experiences (empty = all).
insert into public.packages (code, name, tagline, min_guests, max_guests, adjustment_percent, inclusions, sort_order, experience_ids) values
  ('duo',   'The Duo',   'For any two people: friends, family or colleagues.', 2, 2, 0,
   array['Everything in the experience, for two'], 1, '{}'),
  ('squad', 'The Squad', 'For four in the Splatter Room.', 4, 4, 0,
   array['Everything in the experience, for four', 'One payment for everyone, then each guest registers'], 2,
   array(select id from public.experiences where slug = 'the-splatter-room')),
  ('crew',  'The Crew',  'For groups of 6 to 12.', 6, 12, 0,
   array['Everything in the experience, for the whole group', 'One payment for everyone, then each guest registers'], 3,
   array(select id from public.experiences where slug = 'figurine-painting'));

-- Sally's has no 9 PM session (weekly closure; editable in admin).
insert into public.location_weekly_closures (location_id, weekday, session_template_id)
select l.id, d, t.id
  from public.locations l, generate_series(1, 7) d, public.session_templates t
 where l.slug = 'sallys-fine-wines-and-spirits' and t.start_time = '21:00';

-- ---------------------------------------------------------------------------
-- Add-ons: names from the brief; prices to be set by the owner (inactive until then)
-- ---------------------------------------------------------------------------
insert into public.addons (name, description, price, charged_per, active, sort_order) values
  ('Celebration table decor with a sparkler', 'Make it a celebration: decorated table and a sparkler moment.', null, 'booking', false, 1),
  ('Gift box for each figurine', 'A gift box so every guest can take their figurine home in style.', null, 'guest', false, 2),
  ('Extra platter', 'One more platter for the table.', null, 'booking', false, 3),
  ('Drinks upgrade', 'Upgrade the drinks for your group.', null, 'guest', false, 4);

-- ---------------------------------------------------------------------------
-- FAQ
-- ---------------------------------------------------------------------------
insert into public.faq_items (category, question, answer_md, sort_order) values
-- About the experience
('experience', 'What is Art I Do?',
 'Art I Do is a creative studio and social experience in Lagos. You come to create, connect, eat, drink and make memories, and you leave with something you made. Come as you are. Leave with a creation and a memory.', 1),
('experience', 'Do I need any artistic experience?',
 'None at all. The Art I Do team is there to help, and nobody is grading you (except maybe Chief Brushwell, if he turns up).', 2),
('experience', 'What''s included?',
 'Every standard booking includes the Art I Do Universe icebreaker and a character card, your creative activity and figurine, paints, brushes and equipment, aprons, help from our team, food platters and drinks, all in a two-and-a-half-hour session.', 3),
('experience', 'Can I take my artwork home?',
 'Yes. Your creation goes home with you.', 4),
('experience', 'How long is a session?',
 'Two and a half hours, starting with the 30-minute Art I Do Universe icebreaker.', 5),
('experience', 'What times are the sessions?',
$faq$Every session is **two and a half hours**. Pick your date and time when you book.

**Art I Do Studio, Lekki Phase 1**
- 12:00 PM – 2:30 PM
- 3:00 PM – 5:30 PM
- 6:00 PM – 8:30 PM (18+)
- 9:00 PM – 11:30 PM (18+)

**Sally's, Ikoyi** (18+ at every session)
- 12:00 PM – 2:30 PM
- 3:00 PM – 5:30 PM
- 6:00 PM – 8:30 PM$faq$, 6),
('experience', 'How does the icebreaker work?',
 'When you arrive, you pick a mystery number. After a short guessing game run by your host, you receive the character card that matches your number: a fictional name, a profession, a personality and one fun mission. You keep your new identity while you create. It''s included in every standard booking at no extra cost, and you never choose a character in advance.', 7),
('experience', 'What is the Splatter Room?',
 'The Splatter Room is open at the Art I Do Studio in Lekki Phase 1. Book it for 2 guests (The Duo) or 4 guests (The Squad). Suit up, grab the paint and let it fly.', 8),
-- Bookings
('bookings', 'Can I book for just two people?',
 'Yes. The Duo is for exactly two guests: friends, family, colleagues, anyone.', 1),
('bookings', 'Can one person pay for the whole group?',
 'Yes. The organiser pays for everyone in one bank transfer. Once the payment is verified, you get a group code to share, and each guest registers with their own age range and allergies.', 2),
('bookings', 'What about groups larger than 12?',
 'Groups larger than 12 at the Art I Do Studio, or 10 at Sally''s, are private events. Send us an enquiry and we''ll prepare a quotation.', 3),
('bookings', 'Can children come?',
 'Yes, at the Art I Do Studio. Tell us at booking if anyone is under 18, with their ages, so we can prepare the right figurines, food and setup. Under-18s can book the daytime sessions (12:00 PM and 3:00 PM); evening sessions are 18+. Sally''s in Ikoyi is 18+ at every session.', 4),
('bookings', 'How do I pay?',
 'By bank transfer only. After you book, you''ll see our account details, the exact amount and your booking reference to use as the narration. Upload your receipt, and we confirm your booking once we''ve verified the payment.', 5),
('bookings', 'Can I change my booking?',
 'You can reschedule with at least 48 hours'' notice, because fresh platters are prepared for every session. Bank transfers are non-refundable.', 6),
-- Food and drinks
('food', 'Is food included?',
 'Yes. Every standard booking includes food platters and drinks. Each venue''s menu is shown on its location page.', 1),
('food', 'What if I have allergies?',
 'Tell us. The organiser can add the group''s allergies when booking, and every guest adds their own when they register with the group code. If it''s after the registration deadline, message us on WhatsApp.', 2),
('food', 'Are there vegetarian options?',
 'Let us know your dietary needs when you book or register. We follow each venue''s confirmed menu and can''t promise options beyond it.', 3),
('food', 'Can we have a special menu for a private event?',
 'Yes, private events can include special menus. Tell us what you need in your enquiry and we''ll include it in your quotation.', 4),
-- Practical information
('practical', 'Where are you?',
 'See our Locations page for every studio address. Each booking shows exactly where you''re going.', 1),
('practical', 'When should I arrive?',
 'At least 10 minutes before your session starts, so you can pick your mystery number.', 2),
('practical', 'What if I''m late?',
 'Sessions end on time at the two-and-a-half-hour mark, even if guests arrive late, so please give yourself time.', 3),
('practical', 'Is there parking?',
 'Parking varies by venue. Message us on WhatsApp and we''ll tell you what to expect.', 4),
('practical', 'What should I wear?',
 'Something you''re happy to have fun in. Aprons are provided, though paint can occasionally find sneakers.', 5);

-- ---------------------------------------------------------------------------
-- Art I Do Universe characters (30) and sets
-- ---------------------------------------------------------------------------
insert into public.characters (name, profession, personality, mission) values
('Madam Glitter Okonkwo', 'Retired opera singer, now a florist', 'Dramatic about everything, especially snacks', 'Hum your answer to the next question anyone asks you'),
('Chief Brushwell Adeyemi', 'Undercover art critic', 'Secretly grading every canvas in the room', 'Give three people a very serious one-word review of their work'),
('Captain Splash Martins', 'Professional puddle inspector', 'Fearless, slightly damp', 'Find the boldest colour in the room and name it like a racehorse'),
('Dr. Vinyl Bassey', 'DJ to the royal family', 'Speaks only in song titles when nervous', 'Start a 10-second dance break once before the session ends'),
('Professor Sparkle Eze', 'Inventor of the self-buttering bread', 'Believes every problem needs a gadget', 'Explain your figurine to someone as if it''s your newest invention'),
('Lady Velvet Danjuma', 'Head of the National Pillow Council', 'Extremely relaxed, deeply fluffy', 'Tell someone their brushwork is "very soft, very cushion"'),
('Agent Zigzag Okafor', 'Secret agent searching for the perfect jollof', 'Suspicious of all rice', 'Lean in and whisper "the jollof is safe" to someone at your table'),
('Uncle Thunder Babatunde', 'Weather forecaster who is always wrong', 'Confident, cheerful, never correct', 'Give your table a dramatic forecast for the next 10 minutes'),
('Aunty Rhythm Nwosu', 'Director of a choir that doesn''t exist yet', 'Conducts every conversation with her hands', 'Conduct the room for five seconds the next time the song changes'),
('Sir Doodle Ogunleye', 'Royal doodler to a very small kingdom', 'Polite to a fault, bows a lot', 'Bow to everyone who compliments your work'),
('Miss Confetti Ibrahim', 'Party planner for goldfish birthdays', 'Celebrates absolutely everything', 'Throw a tiny celebration every time someone at your table finishes a colour'),
('Baron Teacup Eniola', 'Professional tea taster who doesn''t like tea', 'Sophisticated, mildly confused', 'Describe your drink to someone like a very fine wine'),
('Coach Hurricane Obi', 'Motivational coach for houseplants', 'Encourages everything, loudly', 'Give someone a full pep talk about their figurine in under 10 seconds'),
('Duchess Pepper Akande', 'Spice queen of a famous suya spot', 'Everything is "too sweet" or "not enough pepper"', 'Rate three colours on a pepper scale from 1 to 10'),
('Mr. Echo Uchenna', 'Professional echo for hire', 'Agrees with everyone… everyone… everyone', 'Echo the last word of someone''s sentence three times today'),
('Commander Pixel Hassan', 'Video game tester who never wins', 'Very competitive about very small things', 'Challenge someone to a slow-motion race to the paint water'),
('Madame Mirage Coker', 'Fortune teller who only predicts snacks', 'Mysterious, always hungry', 'Predict which snack the person next to you will pick next'),
('Engineer Wobble Ojo', 'Builds bridges for ants', 'Extremely careful, extremely tiny', 'Narrate one brushstroke like a delicate engineering operation'),
('Princess Puddle Ayodele', 'Heir to the throne of the Rain Kingdom', 'Gracious, loves a grand entrance', 'Make a royal entrance the next time you return to your seat'),
('Detective Crumbs Nnamdi', 'Investigator of missing biscuits', 'Asks questions, takes notes, solves nothing', 'Interview someone about where they were when the platter arrived'),
('Granny Turbo Adebayo', 'Retired rally driver, now knits', 'Calm until someone says "go"', 'Say "vroom" quietly every time you pick up a new brush'),
('Mister Moonwalk Effiong', 'Astronaut who only walks backwards', 'Very smooth, slightly lost', 'Moonwalk one step the next time you stand up'),
('Countess Ribbon Abubakar', 'Three-time gift-wrapping champion', 'Can''t resist putting a bow on things', 'Name your finished figurine and introduce it to the table like a guest of honour'),
('Maestro Swirl Okeke', 'Conductor of a colour orchestra', 'Hears music in every colour', 'Tell someone what song their colour choices sound like'),
('Admiral Bubbles Oyelaran', 'Captain of a ship that only sails in bathtubs', 'Brave, proud, quite damp', 'Salute everyone you see using the colour blue'),
('Chef Biscuit Olawale', 'Runs a restaurant that serves dessert first', 'Has strong opinions about anything sweet', 'Describe your figurine as if it''s the star dessert on a menu'),
('Mr. Tinsel Chukwuma', 'Chief elf supervisor', 'Very jolly, slightly stressed', 'Wish three people "Merry Christmas": one whisper, one opera voice, one robot voice'),
('Mrs. Snowflake Adewale', 'Imports snow to Lagos (business is slow)', 'Unshakeably optimistic', 'Convince someone it will snow in Lagos this year'),
('Sergeant Sleigh Bello', 'Head of reindeer traffic control', 'Strict about parking, soft about cookies', 'Direct the brush traffic at your table for 10 seconds'),
('Aunty Carol Agbaje', 'Carol singer for lifts and elevators', 'Can''t stop humming', 'Hum a few notes of a carol whenever someone says "colour"');

insert into public.character_sets (name, description) values
  ('Classic', 'The everyday Art I Do Universe line-up.'),
  ('Corporate-friendly', 'Gentle missions that work for colleagues and team bonding.'),
  ('Christmas', 'Festive characters for December sessions.');

-- Classic: everyone except the Christmas specials
insert into public.character_set_items (set_id, character_id)
select s.id, c.id
from public.character_sets s, public.characters c
where s.name = 'Classic'
  and c.name not in ('Mr. Tinsel Chukwuma', 'Mrs. Snowflake Adewale', 'Sergeant Sleigh Bello', 'Aunty Carol Agbaje');

insert into public.character_set_items (set_id, character_id)
select s.id, c.id
from public.character_sets s, public.characters c
where s.name = 'Corporate-friendly'
  and c.name in (
    'Chief Brushwell Adeyemi', 'Professor Sparkle Eze', 'Agent Zigzag Okafor',
    'Uncle Thunder Babatunde', 'Baron Teacup Eniola', 'Coach Hurricane Obi',
    'Duchess Pepper Akande', 'Commander Pixel Hassan', 'Madame Mirage Coker',
    'Engineer Wobble Ojo', 'Detective Crumbs Nnamdi', 'Countess Ribbon Abubakar',
    'Maestro Swirl Okeke', 'Chef Biscuit Olawale', 'Captain Splash Martins',
    'Sir Doodle Ogunleye'
  );

insert into public.character_set_items (set_id, character_id)
select s.id, c.id
from public.character_sets s, public.characters c
where s.name = 'Christmas'
  and c.name in (
    'Mr. Tinsel Chukwuma', 'Mrs. Snowflake Adewale', 'Sergeant Sleigh Bello',
    'Aunty Carol Agbaje', 'Madam Glitter Okonkwo', 'Dr. Vinyl Bassey',
    'Lady Velvet Danjuma', 'Miss Confetti Ibrahim', 'Baron Teacup Eniola',
    'Princess Puddle Ayodele', 'Countess Ribbon Abubakar', 'Chef Biscuit Olawale'
  );
