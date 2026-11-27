package com.coucou.android

import org.junit.Assert.assertEquals
import org.junit.Test

class AttributionTest {
    @Test fun nameAndRepoMatchPermission() {
        assertEquals("Coucou for Android", Attribution.APP_NAME)
        assertEquals("https://github.com/Halfszin/melow", Attribution.REPO_URL)
    }
}
