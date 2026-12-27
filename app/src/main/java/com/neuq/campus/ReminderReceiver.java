package com.neuq.campus;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Reminders.ACTION.equals(intent.getAction())) return;
        String id = intent.getStringExtra(Reminders.EXTRA_ID);
        long at = intent.getLongExtra(Reminders.EXTRA_AT, 0L);
        Reminders.fire(context, id, at);
    }
}
