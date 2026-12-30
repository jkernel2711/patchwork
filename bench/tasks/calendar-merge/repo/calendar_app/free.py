from .busy import merge


def free_slots(meetings, day_start, day_end, shortest=1):
    """Gaps of at least `shortest` minutes between day_start and day_end."""
    slots = []
    cursor = day_start
    for start, end in merge(meetings):
        if start - cursor >= shortest:
            slots.append((cursor, start))
        cursor = end
    if day_end - cursor >= shortest:
        slots.append((cursor, day_end))
    return slots
