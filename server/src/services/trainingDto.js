const idKey = (id) => String(id).toLowerCase();

function scheduleOf(session) {
  return {
    start: session.schedule.start,
    end: session.schedule.end,
  };
}

function toStudentItem(session, userId) {
  const attendees = session.attendees || [];
  const registeredCount = attendees.length;
  const seatsLeft = Math.max(0, session.capacity - registeredCount);
  const mine = attendees.find((row) => idKey(row.userId) === idKey(userId));
  const registered = Boolean(mine);
  return {
    id: String(session._id),
    title: session.title,
    schedule: scheduleOf(session),
    venue: session.venue,
    capacity: session.capacity,
    registeredCount,
    seatsLeft,
    registered,
    attended: registered ? Boolean(mine.attended) : null,
  };
}

function toStaffItem(session, counts) {
  return {
    id: String(session._id),
    title: session.title,
    schedule: scheduleOf(session),
    venue: session.venue,
    capacity: session.capacity,
    registeredCount: counts.registeredCount,
    attendedCount: counts.attendedCount,
    createdAt: session.createdAt,
  };
}

module.exports = { toStudentItem, toStaffItem, idKey };
