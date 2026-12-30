-- =============================================================================
-- KPX — MODULE 15: Work made by an outside labo ("Labo")
-- lab · lab_order · lab_order_item · lab_trip · lab_trip_price · lab_order_event
--
-- Source of truth: Design/plan/decisions.md, 2026-12-30
-- Build order:     after modules 1 and 4. db/upgrades reads this file too
--
-- Entries only: nothing is printed and nothing is sent to a labo, and what the
-- clinic pays a labo is not recorded. The cost is for the clinic's own books and
-- counts on the day the work was sent. No triggers: the API owns every rule.
-- =============================================================================

-- The clinic's labos. The list starts empty.
CREATE TABLE lab (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL CHECK (length(trim(name)) > 0),
    phone      TEXT,
    added_by   TEXT NOT NULL REFERENCES app_user(id),
    added_at   TEXT NOT NULL
);

-- One "phiếu labo": some of one plan's services, made by one labo. It goes there
-- and back as often as it takes (lab_trip) until it is fitted.
CREATE TABLE lab_order (
    id                TEXT PRIMARY KEY,
    treatment_plan_id TEXT NOT NULL REFERENCES treatment_plan(id) ON DELETE CASCADE,
    lab_id            TEXT NOT NULL REFERENCES lab(id),
    -- "A2"; NULL when it has none, as a night guard
    shade             TEXT,
    -- a day at the clinic, YYYY-MM-DD; emptied when the work goes back to the labo
    fitted_on         TEXT,
    cancelled_at      TEXT,
    cancel_reason     TEXT,

    CHECK ((cancelled_at IS NULL) = (cancel_reason IS NULL))
);

-- The services in it. That they are this plan's is the API's to see to.
CREATE TABLE lab_order_item (
    lab_order_id TEXT NOT NULL REFERENCES lab_order(id) ON DELETE CASCADE,
    procedure_id TEXT NOT NULL REFERENCES treatment_procedure(id) ON DELETE CASCADE,
    PRIMARY KEY (lab_order_id, procedure_id)
);

-- Once to the labo and back. The three days are days at the clinic, YYYY-MM-DD.
CREATE TABLE lab_trip (
    id           TEXT PRIMARY KEY,
    lab_order_id TEXT NOT NULL REFERENCES lab_order(id) ON DELETE CASCADE,
    number       INTEGER NOT NULL CHECK (number > 0),
    -- TryIn: tried in the mouth, the labo goes on with it. The other two are made again
    reason       TEXT NOT NULL CHECK (reason IN ('First','TryIn','LabFault','ClinicFault')),
    instructions TEXT,
    sent_on      TEXT NOT NULL,
    due_on       TEXT NOT NULL,
    -- NULL: still at the labo
    returned_on  TEXT,

    UNIQUE (lab_order_id, number),
    CHECK ((reason = 'First') = (number = 1)),
    CHECK (due_on >= sent_on),
    CHECK (returned_on IS NULL OR returned_on >= sent_on)
);

-- What the labo asks for each service of a trip; its cost is the two multiplied.
CREATE TABLE lab_trip_price (
    lab_trip_id  TEXT NOT NULL REFERENCES lab_trip(id) ON DELETE CASCADE,
    procedure_id TEXT NOT NULL REFERENCES treatment_procedure(id) ON DELETE CASCADE,
    -- NULL: not written down yet
    price_vnd    INTEGER CHECK (price_vnd IS NULL OR price_vnd >= 0),
    -- the teeth of a bridge, the first time; 1 when the price is for all of it
    units        INTEGER NOT NULL CHECK (units > 0),
    PRIMARY KEY (lab_trip_id, procedure_id)
);

-- What was done with an order, by whom. Append-only: "Sổ ghi nhận" reads it.
CREATE TABLE lab_order_event (
    id           TEXT PRIMARY KEY,
    lab_order_id TEXT NOT NULL REFERENCES lab_order(id) ON DELETE CASCADE,
    event        TEXT NOT NULL CHECK (event IN (
                     'Sent','Returned','Fitted','LabChanged','ShadeChanged','DueChanged','CostChanged','Cancelled')),
    trip_number  INTEGER NOT NULL,
    -- the labo at that time
    lab_id       TEXT NOT NULL REFERENCES lab(id),
    -- what a correction changed, as it was written
    was          TEXT,
    now          TEXT,
    done_by      TEXT NOT NULL REFERENCES app_user(id),
    recorded_by  TEXT NOT NULL REFERENCES app_user(id),
    recorded_at  TEXT NOT NULL,
    -- the service whose cost was changed; NULL: it is about the whole order
    procedure_id TEXT REFERENCES treatment_procedure(id)
);

-- One trip at a time: work that is at the labo cannot be sent there again.
CREATE UNIQUE INDEX uq_lab_trip_out     ON lab_trip(lab_order_id) WHERE returned_on IS NULL;
CREATE INDEX idx_lab_order_plan         ON lab_order(treatment_plan_id);
CREATE INDEX idx_lab_order_lab          ON lab_order(lab_id);
CREATE INDEX idx_lab_item_procedure     ON lab_order_item(procedure_id);
CREATE INDEX idx_lab_event_order        ON lab_order_event(lab_order_id, recorded_at);
