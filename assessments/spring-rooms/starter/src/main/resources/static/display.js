function display(meeting) {
  const hour = Math.floor(meeting.startMinute / 60);
  const minute = String(meeting.startMinute % 60).padStart(2, '0');
  const suffix = hour > 12 ? 'PM' : 'AM';
  return (hour % 12 || 12) + ':' + minute + ' ' + suffix;
}
