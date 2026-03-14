-- Reviews table for studio ratings
CREATE TABLE IF NOT EXISTS reviews (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    studio_id UUID NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
    booking_id UUID REFERENCES bookings(id),
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, booking_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_studio ON reviews(studio_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_user ON reviews(user_id, created_at DESC);

-- Add instructor_bio, difficulty_level, image_url to classes (if not exists)
ALTER TABLE classes ADD COLUMN IF NOT EXISTS instructor_bio TEXT;
ALTER TABLE classes ADD COLUMN IF NOT EXISTS difficulty_level VARCHAR(20) DEFAULT 'all_levels';
ALTER TABLE classes ADD COLUMN IF NOT EXISTS image_url TEXT;
