-- Mova Seed Data — Kelowna, BC, Canada

-- Plans (CAD pricing)
INSERT INTO plans (name, slug, price_cents, currency, credits, max_rollover, description, features, sort_order, is_active) VALUES
('Starter',   'starter',   2900,  'CAD', 40,  40,  '2-3 classes per month',   '["Access to all studios", "Credit rollover", "Cancel anytime"]', 1, true),
('Happiness', 'happiness', 4900,  'CAD', 65,  65,  '3-5 classes per month',   '["Access to all studios", "Credit rollover", "Cancel anytime", "Priority booking"]', 2, true),
('Joy',       'joy',       8900,  'CAD', 125, 125, '6-9 classes per month',   '["Access to all studios", "Credit rollover", "Cancel anytime", "Priority booking"]', 3, true),
('Bliss',     'bliss',     12900, 'CAD', 180, 180, '10-14 classes per month',  '["Access to all studios", "Credit rollover", "Cancel anytime", "Priority booking", "Guest passes"]', 4, true),
('Ecstasy',   'ecstasy',   17900, 'CAD', 255, 255, '15+ classes per month',   '["Access to all studios", "Credit rollover", "Cancel anytime", "Priority booking", "Guest passes", "Exclusive events"]', 5, true);

-- Set Starter promotional upgrade to Happiness
UPDATE plans SET promotional_upgrade_to = (SELECT id FROM plans WHERE slug = 'happiness') WHERE slug = 'starter';

-- Sample admin user (password: admin123 - change in production)
INSERT INTO users (email, password_hash, first_name, last_name, role, referral_code) VALUES
('admin@mova.app', '$2b$12$38k8v3HJbMoGihEbkqD8J.yxyrdhk2WaEcQ.NvcX2g8aUgfMw.c06', 'Callie', 'Rounds', 'admin', 'MOVA-ADMIN');

-- Studios (real Kelowna, BC locations)
INSERT INTO studios (name, slug, description, short_description, address, city, country, latitude, longitude, categories, amenities, credit_cost, is_active, is_featured) VALUES
('Our Yoga Space', 'our-yoga-space', 'A vinyasa-based infrared heated yoga studio in the heart of downtown Kelowna, just steps from Okanagan Lake. Heated to a comfortable 85F for deeper stretches and detox.', 'Infrared hot yoga downtown Kelowna', '1445 Ellis St', 'Kelowna', 'Canada', 49.8875, -119.4958, '["yoga", "hot_yoga"]', '["showers", "lockers", "mat_rental", "wifi"]', 6, true, true),
('Pranify Yoga', 'pranify-yoga', 'A hot yoga studio in Kelowna''s Pandosy Mission neighbourhood. Classes heated to 40C with 40% humidity. Featuring the Sun Room (heated sanctuary) and Moon Room (non-heated space). Hatha, vinyasa, and yin for every body.', 'Hot yoga in Pandosy Mission', '2900 Pandosy St #206', 'Kelowna', 'Canada', 49.8680, -119.4830, '["yoga", "hot_yoga", "meditation"]', '["showers", "lockers", "mat_rental", "water_fountain"]', 7, true, true),
('CrossFit Okanagan', 'crossfit-okanagan', 'Kelowna''s top-rated CrossFit gym on Richter Street. Offering CrossFit classes, HYROX training, personal training, open gym, teens program, barbell club, and competitive development.', 'Top-rated CrossFit on Richter', '1040 Richter St', 'Kelowna', 'Canada', 49.8835, -119.4880, '["functional", "hiit", "strength"]', '["showers", "lockers", "parking", "chalk", "water_fountain"]', 8, true, true),
('Sweat Studios', 'sweat-studios', 'Kelowna''s premiere group fitness studio on Lawrence Ave. Offering barre, boot camp, cycle, Pilates, yoga, and Zumba with child minding available.', 'Barre, boot camp, cycle, Pilates on Lawrence', '529 Lawrence Ave', 'Kelowna', 'Canada', 49.8870, -119.4975, '["barre", "hiit", "cycling", "pilates", "yoga"]', '["showers", "lockers", "child_minding", "water_fountain"]', 7, true, true),
('Pace Spin Studio', 'pace-spin-studio', 'Full-body spin classes with fantastic instructors, curated playlists, premium sound system, and Stages Bikes. Super clean changing rooms and free parking on Harvey Ave.', 'Premium spin studio on Harvey', '1717 Harvey Ave #5', 'Kelowna', 'Canada', 49.8825, -119.4870, '["cycling", "hiit"]', '["showers", "lockers", "parking", "cycling_shoes"]', 7, true, true),
('MYE Studio', 'mye-studio', 'A boutique yoga, Pilates, barre, strength, and myofascial rollout studio in Kelowna''s Upper Mission at Mission Village at the Ponds.', 'Yoga, Pilates, barre in Upper Mission', '130-940 Frost Rd', 'Kelowna', 'Canada', 49.8580, -119.4700, '["yoga", "pilates", "barre", "strength"]', '["showers", "lockers", "mat_rental", "parking"]', 6, true, true),
('Oxygen Yoga & Fitness', 'oxygen-yoga-fitness', 'Unique group yoga and fitness fusion classes with FAR infrared heat therapy. Intense cardio, core workouts, balance training, flexibility, and boxing-inspired sessions.', 'Infrared yoga and fitness fusion on Harvey', '1950 Harvey Ave #117', 'Kelowna', 'Canada', 49.8820, -119.4835, '["yoga", "boxing", "hiit", "recovery"]', '["showers", "lockers", "parking", "infrared_heat"]', 7, true, true),
('Bliss Yoga Lounge', 'bliss-yoga-lounge', 'Located downtown across from The Sails fountain on Bernard Ave. Offering a variety of both hot and warm yoga classes in a welcoming, community-focused space.', 'Hot and warm yoga on Bernard', '223 Bernard Ave', 'Kelowna', 'Canada', 49.8865, -119.4965, '["yoga", "hot_yoga", "meditation"]', '["showers", "lockers", "mat_rental", "tea_lounge"]', 6, true, true),
('Invati Yoga & Wellness', 'invati-yoga', 'A warm and hot yoga studio on Chandler Street offering infrared-heated hatha, vinyasa, ashtanga, and yin classes. Wellness workshops and community events.', 'Hot yoga and wellness on Chandler', '1829 Chandler St', 'Kelowna', 'Canada', 49.8700, -119.4780, '["yoga", "hot_yoga", "recovery"]', '["showers", "lockers", "mat_rental", "wifi"]', 7, true, false),
('30 Minute Hit', 'thirty-minute-hit', 'A kickboxing and boxing fitness circuit designed for busy schedules. Fast-paced, full-body workout combining boxing, kickboxing, and functional training in just 30 minutes.', 'Kickboxing fitness circuit on Harvey', '1574 Harvey Ave', 'Kelowna', 'Canada', 49.8828, -119.4900, '["boxing", "kickboxing", "hiit"]', '["lockers", "wraps_included", "parking"]', 5, true, false),
('Global Fitness & Racquet Centre', 'global-fitness', 'Kelowna''s premier fitness facility with racquet and court sports, two floors of weights and gym space, boxing ring, group fitness classes, and indoor courts.', 'Full-service gym with courts and boxing', '2939 Pandosy St', 'Kelowna', 'Canada', 49.8660, -119.4810, '["strength", "boxing", "hiit", "recovery"]', '["showers", "lockers", "parking", "sauna", "pool", "courts"]', 6, true, false),
('GoodLife Fitness', 'goodlife-fitness', 'State-of-the-art equipment, spacious workout areas, and group fitness classes for all abilities at the Capri Centre location on Gordon Drive.', 'Full gym and group fitness at Capri Centre', '1835 Gordon Dr #119', 'Kelowna', 'Canada', 49.8750, -119.4820, '["strength", "hiit", "cycling"]', '["showers", "lockers", "parking", "wifi", "towel_service"]', 5, true, false),
('Kelowna Yoga House', 'kelowna-yoga-house', 'A community-centered yoga studio offering accessible classes for all levels. Emphasis on mindfulness, breath work, and building a strong personal practice.', 'Community yoga for all levels', '1312 Water St #201', 'Kelowna', 'Canada', 49.8860, -119.4945, '["yoga", "meditation"]', '["mat_rental", "wifi", "water_fountain"]', 5, true, false),
('H2O Adventure + Fitness Centre', 'h2o-fitness', 'Kelowna''s aquatic and fitness destination with a 50m pool, waterslides, hot tub, weight room, group fitness studios, and climbing wall. City-operated facility.', 'Aquatic and fitness centre', '4075 Gordon Dr', 'Kelowna', 'Canada', 49.8550, -119.4750, '["recovery", "hiit", "strength"]', '["pool", "showers", "lockers", "parking", "sauna", "climbing_wall"]', 6, true, false),
('Community Athletics', 'community-athletics', 'Functional fitness training combining CrossFit methodology with community-driven programming. Welcoming environment for all fitness levels.', 'Functional fitness and CrossFit', '1405 St Paul St #7', 'Kelowna', 'Canada', 49.8845, -119.4920, '["functional", "hiit", "strength"]', '["showers", "lockers", "parking", "chalk"]', 7, true, false);

-- Classes for each studio
INSERT INTO classes (studio_id, name, instructor_name, category, credit_cost, max_capacity, duration_minutes) VALUES
-- Our Yoga Space
((SELECT id FROM studios WHERE slug = 'our-yoga-space'), 'Hot Vinyasa Flow', 'Jenna Mitchell', 'yoga', 6, 25, 60),
((SELECT id FROM studios WHERE slug = 'our-yoga-space'), 'Infrared Yin', 'Tara Chen', 'yoga', 6, 20, 75),
((SELECT id FROM studios WHERE slug = 'our-yoga-space'), 'Power Hour', 'Jenna Mitchell', 'yoga', 7, 25, 60),
-- Pranify Yoga
((SELECT id FROM studios WHERE slug = 'pranify-yoga'), 'Sun Room Hatha', 'Megan Lawson', 'yoga', 7, 30, 60),
((SELECT id FROM studios WHERE slug = 'pranify-yoga'), 'Hot Vinyasa', 'Riley Thompson', 'yoga', 7, 30, 75),
((SELECT id FROM studios WHERE slug = 'pranify-yoga'), 'Moon Room Yin', 'Megan Lawson', 'yoga', 6, 20, 90),
-- CrossFit Okanagan
((SELECT id FROM studios WHERE slug = 'crossfit-okanagan'), 'CrossFit WOD', 'Brett Olson', 'functional', 8, 16, 60),
((SELECT id FROM studios WHERE slug = 'crossfit-okanagan'), 'HYROX Training', 'Kyle Parsons', 'hiit', 8, 20, 60),
((SELECT id FROM studios WHERE slug = 'crossfit-okanagan'), 'Barbell Club', 'Brett Olson', 'strength', 8, 12, 75),
-- Sweat Studios
((SELECT id FROM studios WHERE slug = 'sweat-studios'), 'Barre Burn', 'Alexa Reid', 'barre', 7, 20, 50),
((SELECT id FROM studios WHERE slug = 'sweat-studios'), 'Sweat Cycle', 'Jordan Hill', 'cycling', 7, 28, 45),
((SELECT id FROM studios WHERE slug = 'sweat-studios'), 'Boot Camp', 'Jordan Hill', 'hiit', 7, 24, 45),
-- Pace Spin Studio
((SELECT id FROM studios WHERE slug = 'pace-spin-studio'), 'Rhythm Ride', 'Sam Macleod', 'cycling', 7, 32, 45),
((SELECT id FROM studios WHERE slug = 'pace-spin-studio'), 'Power Intervals', 'Chloe Baxter', 'cycling', 7, 32, 45),
-- MYE Studio
((SELECT id FROM studios WHERE slug = 'mye-studio'), 'Pilates Reformer', 'Nicole Fraser', 'pilates', 7, 10, 55),
((SELECT id FROM studios WHERE slug = 'mye-studio'), 'Barre Flow', 'Nicole Fraser', 'barre', 6, 16, 50),
((SELECT id FROM studios WHERE slug = 'mye-studio'), 'Vinyasa Yoga', 'Erin Brooke', 'yoga', 6, 20, 60),
-- Oxygen Yoga & Fitness
((SELECT id FROM studios WHERE slug = 'oxygen-yoga-fitness'), 'Infrared Yoga Fusion', 'Danielle Park', 'yoga', 7, 25, 60),
((SELECT id FROM studios WHERE slug = 'oxygen-yoga-fitness'), 'Boxing Bootcamp', 'Marcus Frey', 'boxing', 7, 20, 45),
((SELECT id FROM studios WHERE slug = 'oxygen-yoga-fitness'), 'Core & Cardio', 'Danielle Park', 'hiit', 6, 25, 45),
-- Bliss Yoga Lounge
((SELECT id FROM studios WHERE slug = 'bliss-yoga-lounge'), 'Warm Flow', 'Hannah Stewart', 'yoga', 6, 22, 60),
((SELECT id FROM studios WHERE slug = 'bliss-yoga-lounge'), 'Hot Power Yoga', 'Lucas Grant', 'yoga', 7, 22, 75),
-- Invati Yoga & Wellness
((SELECT id FROM studios WHERE slug = 'invati-yoga'), 'Infrared Vinyasa', 'Priya Sharma', 'yoga', 7, 25, 60),
((SELECT id FROM studios WHERE slug = 'invati-yoga'), 'Ashtanga Primary', 'Priya Sharma', 'yoga', 8, 18, 90),
-- 30 Minute Hit
((SELECT id FROM studios WHERE slug = 'thirty-minute-hit'), 'Hit Circuit', 'Kayla Bennett', 'boxing', 5, 12, 30),
((SELECT id FROM studios WHERE slug = 'thirty-minute-hit'), 'Kickboxing Express', 'Kayla Bennett', 'kickboxing', 5, 12, 30),
-- Global Fitness
((SELECT id FROM studios WHERE slug = 'global-fitness'), 'Boxing Ring', 'Derek Fung', 'boxing', 6, 16, 60),
((SELECT id FROM studios WHERE slug = 'global-fitness'), 'Total Body Strength', 'Ashley Moreau', 'strength', 6, 20, 60),
-- GoodLife Fitness
((SELECT id FROM studios WHERE slug = 'goodlife-fitness'), 'HIIT Express', 'Ryan Campbell', 'hiit', 5, 30, 30),
((SELECT id FROM studios WHERE slug = 'goodlife-fitness'), 'Spin Class', 'Taylor Robinson', 'cycling', 5, 30, 45),
-- Kelowna Yoga House
((SELECT id FROM studios WHERE slug = 'kelowna-yoga-house'), 'All Levels Flow', 'Maya Dhillon', 'yoga', 5, 20, 60),
((SELECT id FROM studios WHERE slug = 'kelowna-yoga-house'), 'Meditation & Breathwork', 'Maya Dhillon', 'meditation', 4, 15, 45),
-- H2O Fitness
((SELECT id FROM studios WHERE slug = 'h2o-fitness'), 'Aqua Fit', 'Sarah Leblanc', 'recovery', 6, 25, 45),
((SELECT id FROM studios WHERE slug = 'h2o-fitness'), 'Pool HIIT', 'Chris Walters', 'hiit', 6, 20, 45),
-- Community Athletics
((SELECT id FROM studios WHERE slug = 'community-athletics'), 'Functional Fitness', 'Matt Dionne', 'functional', 7, 16, 60),
((SELECT id FROM studios WHERE slug = 'community-athletics'), 'Open Gym', 'Matt Dionne', 'strength', 5, 20, 90);

-- Schedules (recurring weekly)
INSERT INTO schedules (class_id, day_of_week, start_time, end_time, is_recurring) VALUES
-- Our Yoga Space - Hot Vinyasa Flow: Mon/Wed/Fri 7am, Tue/Thu 6:30am
((SELECT id FROM classes WHERE name = 'Hot Vinyasa Flow' LIMIT 1), 1, '07:00', '08:00', true),
((SELECT id FROM classes WHERE name = 'Hot Vinyasa Flow' LIMIT 1), 3, '07:00', '08:00', true),
((SELECT id FROM classes WHERE name = 'Hot Vinyasa Flow' LIMIT 1), 5, '07:00', '08:00', true),
((SELECT id FROM classes WHERE name = 'Hot Vinyasa Flow' LIMIT 1), 2, '06:30', '07:30', true),
((SELECT id FROM classes WHERE name = 'Hot Vinyasa Flow' LIMIT 1), 4, '06:30', '07:30', true),
-- Infrared Yin: Tue/Thu 10am, Sat 9am
((SELECT id FROM classes WHERE name = 'Infrared Yin' LIMIT 1), 2, '10:00', '11:15', true),
((SELECT id FROM classes WHERE name = 'Infrared Yin' LIMIT 1), 4, '10:00', '11:15', true),
((SELECT id FROM classes WHERE name = 'Infrared Yin' LIMIT 1), 6, '09:00', '10:15', true),
-- Power Hour: Sun 10am, Wed 18:00
((SELECT id FROM classes WHERE name = 'Power Hour' LIMIT 1), 0, '10:00', '11:00', true),
((SELECT id FROM classes WHERE name = 'Power Hour' LIMIT 1), 3, '18:00', '19:00', true),
-- Pranify - Sun Room Hatha: Mon/Wed/Fri 9:30am
((SELECT id FROM classes WHERE name = 'Sun Room Hatha' LIMIT 1), 1, '09:30', '10:30', true),
((SELECT id FROM classes WHERE name = 'Sun Room Hatha' LIMIT 1), 3, '09:30', '10:30', true),
((SELECT id FROM classes WHERE name = 'Sun Room Hatha' LIMIT 1), 5, '09:30', '10:30', true),
-- Hot Vinyasa: Tue/Thu 7am, Sat 8am
((SELECT id FROM classes WHERE name = 'Hot Vinyasa' AND instructor_name = 'Riley Thompson' LIMIT 1), 2, '07:00', '08:15', true),
((SELECT id FROM classes WHERE name = 'Hot Vinyasa' AND instructor_name = 'Riley Thompson' LIMIT 1), 4, '07:00', '08:15', true),
((SELECT id FROM classes WHERE name = 'Hot Vinyasa' AND instructor_name = 'Riley Thompson' LIMIT 1), 6, '08:00', '09:15', true),
-- Moon Room Yin: Sun 16:00, Wed 19:30
((SELECT id FROM classes WHERE name = 'Moon Room Yin' LIMIT 1), 0, '16:00', '17:30', true),
((SELECT id FROM classes WHERE name = 'Moon Room Yin' LIMIT 1), 3, '19:30', '21:00', true),
-- CrossFit WOD: Mon-Fri 6am and 17:30
((SELECT id FROM classes WHERE name = 'CrossFit WOD' LIMIT 1), 1, '06:00', '07:00', true),
((SELECT id FROM classes WHERE name = 'CrossFit WOD' LIMIT 1), 1, '17:30', '18:30', true),
((SELECT id FROM classes WHERE name = 'CrossFit WOD' LIMIT 1), 2, '06:00', '07:00', true),
((SELECT id FROM classes WHERE name = 'CrossFit WOD' LIMIT 1), 3, '06:00', '07:00', true),
((SELECT id FROM classes WHERE name = 'CrossFit WOD' LIMIT 1), 3, '17:30', '18:30', true),
((SELECT id FROM classes WHERE name = 'CrossFit WOD' LIMIT 1), 4, '06:00', '07:00', true),
((SELECT id FROM classes WHERE name = 'CrossFit WOD' LIMIT 1), 5, '06:00', '07:00', true),
-- HYROX: Tue/Thu 18:00, Sat 9am
((SELECT id FROM classes WHERE name = 'HYROX Training' LIMIT 1), 2, '18:00', '19:00', true),
((SELECT id FROM classes WHERE name = 'HYROX Training' LIMIT 1), 4, '18:00', '19:00', true),
((SELECT id FROM classes WHERE name = 'HYROX Training' LIMIT 1), 6, '09:00', '10:00', true),
-- Barbell Club: Mon/Wed/Fri 17:00
((SELECT id FROM classes WHERE name = 'Barbell Club' LIMIT 1), 1, '17:00', '18:15', true),
((SELECT id FROM classes WHERE name = 'Barbell Club' LIMIT 1), 3, '17:00', '18:15', true),
((SELECT id FROM classes WHERE name = 'Barbell Club' LIMIT 1), 5, '17:00', '18:15', true),
-- Sweat Studios - Barre Burn: Mon/Wed/Fri 9am
((SELECT id FROM classes WHERE name = 'Barre Burn' LIMIT 1), 1, '09:00', '09:50', true),
((SELECT id FROM classes WHERE name = 'Barre Burn' LIMIT 1), 3, '09:00', '09:50', true),
((SELECT id FROM classes WHERE name = 'Barre Burn' LIMIT 1), 5, '09:00', '09:50', true),
-- Sweat Cycle: Mon/Wed 12:15, Tue/Thu 18:30
((SELECT id FROM classes WHERE name = 'Sweat Cycle' LIMIT 1), 1, '12:15', '13:00', true),
((SELECT id FROM classes WHERE name = 'Sweat Cycle' LIMIT 1), 3, '12:15', '13:00', true),
((SELECT id FROM classes WHERE name = 'Sweat Cycle' LIMIT 1), 2, '18:30', '19:15', true),
((SELECT id FROM classes WHERE name = 'Sweat Cycle' LIMIT 1), 4, '18:30', '19:15', true),
-- Boot Camp: Tue/Thu 6am, Sat 8am
((SELECT id FROM classes WHERE name = 'Boot Camp' LIMIT 1), 2, '06:00', '06:45', true),
((SELECT id FROM classes WHERE name = 'Boot Camp' LIMIT 1), 4, '06:00', '06:45', true),
((SELECT id FROM classes WHERE name = 'Boot Camp' LIMIT 1), 6, '08:00', '08:45', true),
-- Pace Spin - Rhythm Ride: Mon/Wed/Fri 6:30am and 12:00
((SELECT id FROM classes WHERE name = 'Rhythm Ride' LIMIT 1), 1, '06:30', '07:15', true),
((SELECT id FROM classes WHERE name = 'Rhythm Ride' LIMIT 1), 3, '06:30', '07:15', true),
((SELECT id FROM classes WHERE name = 'Rhythm Ride' LIMIT 1), 5, '06:30', '07:15', true),
((SELECT id FROM classes WHERE name = 'Rhythm Ride' LIMIT 1), 1, '12:00', '12:45', true),
-- Power Intervals: Tue/Thu 7am, Sat 9am
((SELECT id FROM classes WHERE name = 'Power Intervals' LIMIT 1), 2, '07:00', '07:45', true),
((SELECT id FROM classes WHERE name = 'Power Intervals' LIMIT 1), 4, '07:00', '07:45', true),
((SELECT id FROM classes WHERE name = 'Power Intervals' LIMIT 1), 6, '09:00', '09:45', true),
-- MYE Pilates Reformer: Mon/Wed 8am, Fri 9am
((SELECT id FROM classes WHERE name = 'Pilates Reformer' LIMIT 1), 1, '08:00', '08:55', true),
((SELECT id FROM classes WHERE name = 'Pilates Reformer' LIMIT 1), 3, '08:00', '08:55', true),
((SELECT id FROM classes WHERE name = 'Pilates Reformer' LIMIT 1), 5, '09:00', '09:55', true),
-- Barre Flow: Tue/Thu 9:30
((SELECT id FROM classes WHERE name = 'Barre Flow' LIMIT 1), 2, '09:30', '10:20', true),
((SELECT id FROM classes WHERE name = 'Barre Flow' LIMIT 1), 4, '09:30', '10:20', true),
-- Vinyasa Yoga at MYE: Sat 10am, Sun 9am
((SELECT id FROM classes WHERE name = 'Vinyasa Yoga' LIMIT 1), 6, '10:00', '11:00', true),
((SELECT id FROM classes WHERE name = 'Vinyasa Yoga' LIMIT 1), 0, '09:00', '10:00', true),
-- Oxygen - Infrared Yoga Fusion: Mon/Wed/Fri 10am
((SELECT id FROM classes WHERE name = 'Infrared Yoga Fusion' LIMIT 1), 1, '10:00', '11:00', true),
((SELECT id FROM classes WHERE name = 'Infrared Yoga Fusion' LIMIT 1), 3, '10:00', '11:00', true),
((SELECT id FROM classes WHERE name = 'Infrared Yoga Fusion' LIMIT 1), 5, '10:00', '11:00', true),
-- Boxing Bootcamp: Tue/Thu 18:00
((SELECT id FROM classes WHERE name = 'Boxing Bootcamp' LIMIT 1), 2, '18:00', '18:45', true),
((SELECT id FROM classes WHERE name = 'Boxing Bootcamp' LIMIT 1), 4, '18:00', '18:45', true),
-- Bliss - Warm Flow: Mon/Wed/Fri 7:30am
((SELECT id FROM classes WHERE name = 'Warm Flow' LIMIT 1), 1, '07:30', '08:30', true),
((SELECT id FROM classes WHERE name = 'Warm Flow' LIMIT 1), 3, '07:30', '08:30', true),
((SELECT id FROM classes WHERE name = 'Warm Flow' LIMIT 1), 5, '07:30', '08:30', true),
-- Hot Power Yoga: Tue/Thu 12:00, Sat 10am
((SELECT id FROM classes WHERE name = 'Hot Power Yoga' LIMIT 1), 2, '12:00', '13:15', true),
((SELECT id FROM classes WHERE name = 'Hot Power Yoga' LIMIT 1), 4, '12:00', '13:15', true),
((SELECT id FROM classes WHERE name = 'Hot Power Yoga' LIMIT 1), 6, '10:00', '11:15', true),
-- Invati - Infrared Vinyasa: Mon/Wed 17:30, Fri 7am
((SELECT id FROM classes WHERE name = 'Infrared Vinyasa' LIMIT 1), 1, '17:30', '18:30', true),
((SELECT id FROM classes WHERE name = 'Infrared Vinyasa' LIMIT 1), 3, '17:30', '18:30', true),
((SELECT id FROM classes WHERE name = 'Infrared Vinyasa' LIMIT 1), 5, '07:00', '08:00', true),
-- Hit Circuit: Mon-Fri throughout the day (drop-in)
((SELECT id FROM classes WHERE name = 'Hit Circuit' LIMIT 1), 1, '09:00', '09:30', true),
((SELECT id FROM classes WHERE name = 'Hit Circuit' LIMIT 1), 2, '09:00', '09:30', true),
((SELECT id FROM classes WHERE name = 'Hit Circuit' LIMIT 1), 3, '09:00', '09:30', true),
((SELECT id FROM classes WHERE name = 'Hit Circuit' LIMIT 1), 4, '09:00', '09:30', true),
((SELECT id FROM classes WHERE name = 'Hit Circuit' LIMIT 1), 5, '09:00', '09:30', true),
-- Global Fitness - Boxing Ring: Tue/Thu 19:00
((SELECT id FROM classes WHERE name = 'Boxing Ring' LIMIT 1), 2, '19:00', '20:00', true),
((SELECT id FROM classes WHERE name = 'Boxing Ring' LIMIT 1), 4, '19:00', '20:00', true),
-- Total Body Strength: Mon/Wed/Fri 17:00
((SELECT id FROM classes WHERE name = 'Total Body Strength' LIMIT 1), 1, '17:00', '18:00', true),
((SELECT id FROM classes WHERE name = 'Total Body Strength' LIMIT 1), 3, '17:00', '18:00', true),
((SELECT id FROM classes WHERE name = 'Total Body Strength' LIMIT 1), 5, '17:00', '18:00', true),
-- GoodLife - HIIT Express: Mon-Fri 12:00
((SELECT id FROM classes WHERE name = 'HIIT Express' LIMIT 1), 1, '12:00', '12:30', true),
((SELECT id FROM classes WHERE name = 'HIIT Express' LIMIT 1), 2, '12:00', '12:30', true),
((SELECT id FROM classes WHERE name = 'HIIT Express' LIMIT 1), 3, '12:00', '12:30', true),
((SELECT id FROM classes WHERE name = 'HIIT Express' LIMIT 1), 4, '12:00', '12:30', true),
((SELECT id FROM classes WHERE name = 'HIIT Express' LIMIT 1), 5, '12:00', '12:30', true),
-- Spin Class at GoodLife: Tue/Thu 18:00, Sat 9am
((SELECT id FROM classes WHERE name = 'Spin Class' LIMIT 1), 2, '18:00', '18:45', true),
((SELECT id FROM classes WHERE name = 'Spin Class' LIMIT 1), 4, '18:00', '18:45', true),
((SELECT id FROM classes WHERE name = 'Spin Class' LIMIT 1), 6, '09:00', '09:45', true),
-- Kelowna Yoga House - All Levels Flow: Mon/Wed/Fri 10am, Sat 9am
((SELECT id FROM classes WHERE name = 'All Levels Flow' LIMIT 1), 1, '10:00', '11:00', true),
((SELECT id FROM classes WHERE name = 'All Levels Flow' LIMIT 1), 3, '10:00', '11:00', true),
((SELECT id FROM classes WHERE name = 'All Levels Flow' LIMIT 1), 5, '10:00', '11:00', true),
((SELECT id FROM classes WHERE name = 'All Levels Flow' LIMIT 1), 6, '09:00', '10:00', true),
-- Meditation & Breathwork: Sun 9am, Thu 19:00
((SELECT id FROM classes WHERE name = 'Meditation & Breathwork' LIMIT 1), 0, '09:00', '09:45', true),
((SELECT id FROM classes WHERE name = 'Meditation & Breathwork' LIMIT 1), 4, '19:00', '19:45', true),
-- H2O - Aqua Fit: Mon/Wed/Fri 8am
((SELECT id FROM classes WHERE name = 'Aqua Fit' LIMIT 1), 1, '08:00', '08:45', true),
((SELECT id FROM classes WHERE name = 'Aqua Fit' LIMIT 1), 3, '08:00', '08:45', true),
((SELECT id FROM classes WHERE name = 'Aqua Fit' LIMIT 1), 5, '08:00', '08:45', true),
-- Pool HIIT: Tue/Thu 12:00
((SELECT id FROM classes WHERE name = 'Pool HIIT' LIMIT 1), 2, '12:00', '12:45', true),
((SELECT id FROM classes WHERE name = 'Pool HIIT' LIMIT 1), 4, '12:00', '12:45', true),
-- Community Athletics - Functional Fitness: Mon-Fri 6:30am and 17:00
((SELECT id FROM classes WHERE name = 'Functional Fitness' LIMIT 1), 1, '06:30', '07:30', true),
((SELECT id FROM classes WHERE name = 'Functional Fitness' LIMIT 1), 2, '06:30', '07:30', true),
((SELECT id FROM classes WHERE name = 'Functional Fitness' LIMIT 1), 3, '06:30', '07:30', true),
((SELECT id FROM classes WHERE name = 'Functional Fitness' LIMIT 1), 1, '17:00', '18:00', true),
((SELECT id FROM classes WHERE name = 'Functional Fitness' LIMIT 1), 3, '17:00', '18:00', true);

-- Test user (password: testpass123)
INSERT INTO users (email, password_hash, first_name, last_name, role, phone, referral_code) VALUES
('test@mova.app', '$2b$12$d1kvvYpu/VdVNXDEFGXw1.1RS7kvdv6Q6u4sxSbJELbHtmm1cJF5W', 'Test', 'User', 'user', '+12505551234', 'MOVA-TEST');

-- Give test user a subscription (Joy plan) and credits
INSERT INTO subscriptions (user_id, plan_id, status, current_period_start, current_period_end)
SELECT u.id, p.id, 'active', NOW(), NOW() + INTERVAL '30 days'
FROM users u, plans p WHERE u.email = 'test@mova.app' AND p.slug = 'joy';

INSERT INTO credit_ledger (user_id, amount, type, description, balance_after)
SELECT id, 125, 'allocation', 'Joy plan - monthly credits', 125 FROM users WHERE email = 'test@mova.app';

-- Sample promo codes
INSERT INTO promo_codes (code, type, value, max_uses, valid_from, valid_until, first_purchase_only) VALUES
('WELCOME10', 'credits', 10, 1000, NOW(), NOW() + INTERVAL '6 months', true),
('OKANAGAN', 'credits', 15, 500, NOW(), NOW() + INTERVAL '3 months', true),
('MOVALOVE', 'credits', 5, NULL, NOW(), NULL, false);
