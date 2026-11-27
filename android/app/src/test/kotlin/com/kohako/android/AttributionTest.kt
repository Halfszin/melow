package com.kohako.android

import org.junit.Assert.assertEquals
import org.junit.Test

class AttributionTest {
    @Test fun nameAndRepoMatchPermission() {
        assertEquals("Kohako for Android", Attribution.APP_NAME)
        assertEquals("https://github.com/Halfszin/melow", Attribution.REPO_URL)
    }
}
