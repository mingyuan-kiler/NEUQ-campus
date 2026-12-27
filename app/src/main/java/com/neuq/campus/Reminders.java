package com.neuq.campus;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 自定义未办事项的本地定时提醒。
 * 提醒数据单独存入 SharedPreferences，闹钟触发不依赖 WebView 或 App 进程存活。
 */
final class Reminders {
    static final String ACTION = "com.neuq.campus.action.TODO_REMINDER";
    static final String EXTRA_ID = "reminder_id";
    static final String EXTRA_AT = "reminder_at";

    private static final String PREFS = "neuq_campus_reminders";
    private static final String KEY_ITEMS = "items";
    private static final String CHANNEL_ID = "neuq_campus_todo_reminders";

    private Reminders() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject load(Context context) {
        try {
            String raw = prefs(context).getString(KEY_ITEMS, "");
            if (raw != null && !raw.isEmpty()) return new JSONObject(raw);
        } catch (Exception ignored) {
        }
        return new JSONObject();
    }

    private static void save(Context context, JSONObject all) {
        try {
            // commit 而不是 apply：提醒安排完成时立即落盘，避免进程马上被杀导致丢提醒。
            prefs(context).edit().putString(KEY_ITEMS, all.toString()).commit();
        } catch (Exception ignored) {
        }
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (nm.getNotificationChannel(CHANNEL_ID) != null) return;
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "未办事项提醒", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("自定义未办事项到点提醒");
            channel.enableVibration(true);
            nm.createNotificationChannel(channel);
        } catch (Exception ignored) {
        }
    }

    /** 同时检查运行时通知权限、系统级通知开关和提醒频道是否被关闭。 */
    static boolean canNotify(Context context) {
        try {
            if (Build.VERSION.SDK_INT >= 33
                    && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
            if (Build.VERSION.SDK_INT >= 24) {
                NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null && !nm.areNotificationsEnabled()) return false;
            }
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    NotificationChannel channel = nm.getNotificationChannel(CHANNEL_ID);
                    if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) {
                        return false;
                    }
                }
            }
            return true;
        } catch (Exception ignored) {
            return true;
        }
    }

    static void schedule(Context context, String id, String title, long at) {
        if (id == null || id.trim().isEmpty()) throw new IllegalArgumentException("未办事项标识为空");
        if (at <= System.currentTimeMillis()) throw new IllegalArgumentException("提醒时间已经过去");
        String cleanTitle = title == null ? "" : title.trim();
        if (cleanTitle.isEmpty()) cleanTitle = "未办事项提醒";
        if (cleanTitle.length() > 300) cleanTitle = cleanTitle.substring(0, 300);

        ensureChannel(context);
        JSONObject all = load(context);
        try {
            JSONObject item = new JSONObject();
            item.put("title", cleanTitle);
            item.put("at", at);
            all.put(id, item);
        } catch (Exception ignored) {
        }
        save(context, all);
        setAlarm(context, id, at);
    }

    private static void setAlarm(Context context, String id, long at) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent intent = new Intent(context, ReminderReceiver.class)
                    .setAction(ACTION)
                    .putExtra(EXTRA_ID, id)
                    .putExtra(EXTRA_AT, at);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(context, requestCode(id), intent, flags);

            boolean exact = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                exact = am.canScheduleExactAlarms();
            }
            if (exact) {
                try {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } catch (SecurityException e) {
                    exact = false;
                }
            }
            if (!exact) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (Exception ignored) {
        }
    }

    static void cancel(Context context, String id) {
        if (id == null || id.isEmpty()) return;
        JSONObject all = load(context);
        if (all.has(id)) {
            all.remove(id);
            save(context, all);
        }
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent intent = new Intent(context, ReminderReceiver.class).setAction(ACTION);
            int flags = PendingIntent.FLAG_NO_CREATE;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(context, requestCode(id), intent, flags);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        } catch (Exception ignored) {
        }
    }

    static void fire(Context context, String id, long expectedAt) {
        if (id == null || id.isEmpty()) return;
        JSONObject all = load(context);
        JSONObject item = all.optJSONObject(id);
        if (item == null) return; // 已被删除或完成
        long storedAt = item.optLong("at", 0L);
        if (expectedAt > 0L && storedAt != expectedAt) return; // 已改期，忽略旧闹钟
        String title = item.optString("title", "未办事项提醒");
        all.remove(id);
        save(context, all);

        if (!canNotify(context)) return;
        try {
            ensureChannel(context);
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            Notification notification = buildNotification(context, id, title);
            nm.notify(notificationId(id), notification);
        } catch (Exception ignored) {
        }
    }

    @SuppressWarnings("deprecation")
    private static Notification buildNotification(Context context, String id, String title) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(context, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(context, contentRequestCode(id), open, flags);

        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            builder = new Notification.Builder(context, CHANNEL_ID);
        } else {
            builder = new Notification.Builder(context);
        }
        builder.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("未办事项提醒")
                .setContentText(title)
                .setStyle(new Notification.BigTextStyle().bigText(title))
                .setAutoCancel(true)
                .setContentIntent(content)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setDefaults(Notification.DEFAULT_ALL)
                .setPriority(Notification.PRIORITY_HIGH);
        return builder.build();
    }

    static void rescheduleAll(Context context) {
        JSONObject all = load(context);
        JSONArray ids = all.names();
        if (ids == null) return;
        long now = System.currentTimeMillis();
        boolean changed = false;
        for (int i = 0; i < ids.length(); i++) {
            String id = ids.optString(i, "");
            JSONObject item = all.optJSONObject(id);
            if (item == null) continue;
            long at = item.optLong("at", 0L);
            if (at > now) {
                setAlarm(context, id, at);
            } else {
                all.remove(id);
                changed = true;
            }
        }
        if (changed) save(context, all);
    }

    private static int requestCode(String id) {
        return id == null ? 0 : id.hashCode();
    }

    private static int notificationId(String id) {
        return (requestCode(id) & 0x7fffffff) + 1;
    }

    private static int contentRequestCode(String id) {
        return requestCode(id) + 1;
    }
}
