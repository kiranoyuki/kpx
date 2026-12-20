-- =============================================================================
-- KPX — MODULE 10: Booking requests (the public waitlist)
-- booking_request
--
-- Source of truth: Design/plan/checklist.md, step P1; Design/plan/decisions.md,
--                  ruling 3 ("a public booking is a waitlist request")
-- Build order:     after modules 1, 2 and 3; nothing reads from it
--
-- A request is what a member of the public asks for from the patient app: a
-- day and a part of it, maybe a service. It is NOT an appointment. It holds no
-- chair (so it consumes no capacity), takes no money, and names no doctor. A
-- receptionist turns it into a real appointment through the normal booking
-- path, where every booking rule applies, and the request then points at it.
--
-- Why a table and not a chairless appointment: appointment.chair_id is
-- nullable, and a chairless appointment consumes no capacity — a flow that
-- creates them can quietly overbook the clinic (0301's own warning).
--
-- The rules the API enforces (rule-catalogue.md 88, 89, 135–139) are not
-- triggers; the CHECKs below only keep each row self-consistent.
-- =============================================================================

PRAGMA foreign_keys = ON;


CREATE TABLE booking_request (
    id                   TEXT PRIMARY KEY,
    -- the only thing the requester quotes; never their phone or name
    reference_code       TEXT NOT NULL UNIQUE,

    full_name            TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
    -- digits only, as normalised by the API; how duplicates are recognised (rule 139)
    phone                TEXT NOT NULL CHECK (length(phone) BETWEEN 9 AND 11 AND phone NOT GLOB '*[^0-9]*'),
    email                TEXT,

    -- a window, not a slot: the clinic picks the time
    preferred_date       TEXT NOT NULL,
    preferred_period     TEXT NOT NULL CHECK (preferred_period IN ('Morning','Afternoon','Evening')),
    service_category_id  TEXT REFERENCES service_category(id),
    note                 TEXT,

    status               TEXT NOT NULL DEFAULT 'Pending'
                             CHECK (status IN ('Pending','Booked','Declined','Withdrawn')),
    -- set when reception books it; the appointment carries every booking rule
    appointment_id       TEXT UNIQUE REFERENCES appointment(id),
    decline_reason       TEXT,
    handled_by           TEXT REFERENCES app_user(id),
    handled_at           TEXT,

    submitted_at         TEXT NOT NULL DEFAULT (datetime('now')),

    -- Booked, and only Booked, points at an appointment.
    CONSTRAINT ck_breq_booked_has_appointment CHECK (
        (status = 'Booked') = (appointment_id IS NOT NULL)),
    -- A decline says why; nothing else carries a reason.
    CONSTRAINT ck_breq_declined_has_reason CHECK (
        (status = 'Declined') = (decline_reason IS NOT NULL AND length(trim(decline_reason)) > 0)),
    -- Who handled it and when go together, and only once it has left Pending.
    CONSTRAINT ck_breq_handled_together CHECK (
        (handled_by IS NULL) = (handled_at IS NULL) AND
        (status = 'Pending') = (handled_by IS NULL))
);

-- the reception queue, oldest first
CREATE INDEX idx_breq_status_when ON booking_request(status, submitted_at);
-- rule 139: an open request for this phone and window
CREATE INDEX idx_breq_phone_window ON booking_request(phone, preferred_date, preferred_period);
