// Hebrew text, keyed by the English text used in the code (see lib/i18n.js).
// Split by area so each rollout step touches its own file. Keep {variables}
// exactly as in the English key. A missing key just shows in English, so it is
// fine for these files to grow page by page.
import common from './he/common'
import student from './he/student'
import tasks from './he/tasks'
import admin1 from './he/admin1'
import admin2 from './he/admin2'
import admin3 from './he/admin3'
import admin4 from './he/admin4'
import admin5 from './he/admin5'
import admin6 from './he/admin6'
import admin7 from './he/admin7'
import admin8 from './he/admin8'
import admin9 from './he/admin9'
import admin10 from './he/admin10'
import admin11 from './he/admin11'
import admin12 from './he/admin12'

export default { ...common, ...student, ...tasks, ...admin1, ...admin2, ...admin3, ...admin4, ...admin5, ...admin6, ...admin7, ...admin8, ...admin9, ...admin10, ...admin11, ...admin12 }
