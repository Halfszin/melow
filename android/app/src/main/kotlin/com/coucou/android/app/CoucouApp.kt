package com.coucou.android.app

import android.app.Application
import android.content.Context
import com.coucou.android.core.Texts

class CoucouApp : Application() {
    val model: AppModel by lazy { AppModel(this) }

    override fun attachBaseContext(base: Context) {
        // Before Android 13 the language chosen in the app is applied here (from 13 on the system does it).
        super.attachBaseContext(AppLanguage.wrap(base))
    }

    override fun onCreate() {
        super.onCreate()
        // The words of the pure rules follow the app's language like every other text.
        Texts.source = AppLanguage.texts(this)
        // Fork: Portuguese (Brazil) on first launch; the picker in Settings can change it afterwards.
        val prefs = getSharedPreferences("coucou_fork", MODE_PRIVATE)
        if (!prefs.getBoolean("pt_default_set", false)) {
            AppLanguage.set(this, "pt-BR")
            prefs.edit().putBoolean("pt_default_set", true).apply()
        }
    }
}
