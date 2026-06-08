# Distributed Document Proposal

**Đề tài:** Centralized 2-Phase Locking for Distributed Digital Banking Sites  
**Project ID:** #21 - Centralized 2PL  
**Môn học:** Cơ sở dữ liệu phân tán  
**Nhóm:** Central Lockers  
**Thành viên:** Nguyễn Trần Ngọc Duyên - N23DCCN016  
**Ngày hoàn thiện:** 08/06/2026  

> Tài liệu này được viết theo dạng proposal mở rộng kết hợp design document, implementation document, analysis plan và demo plan. File được chia thành 32 trang bằng ký hiệu `\newpage`; khi chuyển sang Word/PDF có thể dùng các page break này để bảo đảm độ dài tối thiểu 30 trang.

\newpage

## Trang 1 - Tóm tắt đề xuất

Đề tài xây dựng một mô phỏng hệ thống ngân hàng số phân tán, trong đó dữ liệu tài khoản được lưu tại nhiều chi nhánh độc lập nhưng việc điều phối tương tranh được kiểm soát bởi một Global Lock Manager trung tâm. Bối cảnh được chọn là ngân hàng số vì đây là miền dữ liệu có yêu cầu cao về tính đúng đắn, tính nhất quán và khả năng xử lý đồng thời. Một giao dịch chuyển tiền hoặc cập nhật số dư nếu bị xử lý sai có thể tạo ra lost update, dirty read hoặc trạng thái dữ liệu không thể giải thích được. Vì vậy, cơ chế khóa hai pha tập trung là một lựa chọn phù hợp để chứng minh cách distributed concurrency control bảo vệ tính nhất quán.

Project triển khai 1.000 tài khoản giả lập trong file `data/accounts.csv`, sau đó phân mảnh ngang theo `BranchID` thành 10 SQLite database riêng biệt: `B01.db` đến `B10.db`. Mỗi database đại diện cho một chi nhánh ngân hàng. Các transaction được tạo bởi simulator, có thể phát sinh từ bất kỳ chi nhánh nào và có thể truy cập tài khoản cục bộ hoặc tài khoản ở chi nhánh khác. Trước khi đọc hoặc ghi dữ liệu, transaction phải gửi yêu cầu READ hoặc WRITE lock đến GLM server đang chạy ở `127.0.0.1:8765`.

Mục tiêu chính của tài liệu là trình bày đầy đủ lý do chọn đề tài, kiến trúc hệ thống, thiết kế dataset, thuật toán Centralized 2PL, chiến lược benchmark, cách ghi log wait time, các tình huống lỗi, kế hoạch demo và các tiêu chí đánh giá. Tài liệu cũng giải thích trade-off quan trọng: Centralized 2PL dễ chứng minh correctness và serializability, nhưng GLM trở thành điểm nghẽn khi số lượng transaction đồng thời tăng.

\newpage

## Trang 2 - Bối cảnh và động lực

Trong các hệ thống ngân hàng thực tế, dữ liệu thường không nằm trong một database duy nhất. Một ngân hàng có nhiều chi nhánh, nhiều vùng địa lý, nhiều hệ thống nghiệp vụ và nhiều lớp dịch vụ cùng truy cập dữ liệu tài khoản. Nếu tất cả thao tác được thực hiện tuần tự, hệ thống có thể giữ được tính đúng đắn nhưng hiệu năng thấp. Nếu cho phép thao tác đồng thời mà không kiểm soát, hệ thống có nguy cơ xuất hiện những lỗi nghiêm trọng như hai transaction cùng ghi vào một tài khoản, đọc dữ liệu chưa commit, hoặc cập nhật chồng lên nhau.

Cơ sở dữ liệu phân tán đặt ra vấn đề khó hơn cơ sở dữ liệu tập trung vì dữ liệu nằm ở nhiều site khác nhau. Một transaction có thể bắt đầu ở chi nhánh B09 nhưng chuyển tiền từ tài khoản ở B01 sang tài khoản ở B03. Điều này làm phát sinh câu hỏi: transaction nên xin lock ở đâu, ai là người quyết định lock được cấp hay phải chờ, và làm sao log được thời gian chờ của từng transaction. Centralized 2PL trả lời câu hỏi này bằng cách đưa quyền cấp lock về một điểm trung tâm: Global Lock Manager.

Động lực của project là tạo ra một mô phỏng đủ rõ để quan sát trực tiếp cơ chế này. Thay vì chỉ viết lý thuyết, project tạo dataset, phân mảnh database, triển khai GLM server, xây dựng transaction worker, chạy benchmark với nhiều mức concurrency và dựng web dashboard để xem kết quả. Nhờ đó, người xem có thể thấy được mối quan hệ giữa lý thuyết và thực nghiệm: khi concurrency tăng, queue tại GLM dài hơn, wait time tăng và throughput có thể giảm.

\newpage

## Trang 3 - Phát biểu bài toán

Bài toán cần giải quyết là điều phối các transaction ngân hàng chạy đồng thời trên dữ liệu phân tán. Hệ thống có nhiều site lưu trữ, mỗi site chứa một phần dữ liệu tài khoản. Transaction có thể là transfer hoặc update. Transfer cần ghi vào hai tài khoản, còn update cần ghi vào một tài khoản và có thể đọc thêm tài khoản khác để kiểm tra điều kiện. Nếu các transaction này chạy cùng lúc mà không có cơ chế khóa, hai transaction có thể cùng đọc số dư cũ rồi ghi số dư mới, làm mất một cập nhật.

Vấn đề trung tâm là xây dựng cơ chế concurrency control có thể bảo đảm rằng trước khi transaction truy cập dữ liệu, nó đã có lock phù hợp. READ lock cho phép nhiều transaction đọc cùng một account khi không có writer. WRITE lock yêu cầu độc quyền, chỉ một transaction được ghi vào account tại một thời điểm. Mọi lock đều được cấp bởi GLM, không dựa vào SQLite internal locking như cơ chế chính. SQLite chỉ đóng vai trò storage engine.

Project phải trả lời bốn câu hỏi cụ thể. Thứ nhất, làm thế nào để mô phỏng một distributed banking database bằng các SQLite site độc lập. Thứ hai, làm thế nào để triển khai GLM như một process/server riêng và buộc mọi transaction gọi đến server đó. Thứ ba, làm thế nào để đo được bottleneck effect thông qua wait time, throughput và queue position. Thứ tư, điều gì xảy ra nếu một node bị sập hoặc nếu transaction chờ lock quá lâu. Các câu hỏi này định hướng toàn bộ thiết kế và phần demo.

\newpage

## Trang 4 - Mục tiêu dự án

Mục tiêu thứ nhất là xây dựng dataset 1.000 tài khoản có schema rõ ràng gồm `AccountID`, `Balance`, `BranchID`. Dataset này đủ nhỏ để chạy nhanh trên máy cá nhân nhưng đủ lớn để mô phỏng nhiều tài khoản thuộc nhiều chi nhánh. Dữ liệu được sinh tự động bằng script để kết quả có thể tái lập.

Mục tiêu thứ hai là phân mảnh ngang dataset theo `BranchID`. Sau khi phân mảnh, mỗi chi nhánh có một SQLite database riêng. Việc tách thành nhiều file database giúp project thể hiện rõ ý tưởng distributed sites: dữ liệu không nằm chung trong một bảng duy nhất mà được route đến site tương ứng.

Mục tiêu thứ ba là triển khai Centralized 2PL. GLM server phải duy trì lock table, queue theo từng account, xử lý READ/WRITE compatibility, cấp lock, ghi nhận wait time, xử lý timeout và release lock sau commit hoặc abort. Transaction không được truy cập dữ liệu trước khi được GLM cấp lock.

Mục tiêu thứ tư là chạy benchmark với 10, 50 và 100 concurrent transactions. Các chỉ số cần đo gồm average wait time, max wait time, throughput, success, failed, abort rate và số lượng cross-site transactions.

Mục tiêu thứ năm là tạo failure demo. Khi B03 offline, transaction đi vào account thuộc B03 phải abort và release lock. Khi lock timeout xảy ra, transaction đang chờ phải abort thay vì treo vô hạn. Hai tình huống này chứng minh hệ thống có cơ chế xử lý lỗi cơ bản.

\newpage

## Trang 5 - Phạm vi và giả định

Project là một mô phỏng học thuật, không phải hệ thống ngân hàng production. Vì vậy, một số giả định được đưa ra để tập trung vào nội dung chính của môn học. Thứ nhất, tất cả site database được chạy trên cùng một máy nhưng lưu bằng nhiều file SQLite khác nhau. Điều này mô phỏng phân tán vật lý ở mức file và route dữ liệu, đồng thời tránh yêu cầu cấu hình nhiều server thật.

Thứ hai, network communication được mô phỏng thông qua HTTP giữa transaction worker và GLM server, cùng với độ trễ local/remote trong site manager. Dù không phải network thật giữa nhiều máy, cơ chế request/response và latency mô phỏng đủ để quan sát tác động của lock coordination.

Thứ ba, transaction model được giới hạn ở hai loại chính: transfer và update. Đây là hai thao tác đại diện tốt cho workload ngân hàng: transfer cần ghi hai account, còn update cần ghi một account. Mô hình này giúp tập trung vào concurrency control thay vì mở rộng quá nhiều nghiệp vụ.

Thứ tư, hệ thống sử dụng Strict 2PL. Lock chỉ được release sau commit hoặc abort. Điều này có thể làm giảm concurrency nhưng giúp giải thích correctness dễ hơn và ngăn dirty read. Thứ năm, deadlock được phòng tránh bằng deterministic lock ordering theo `AccountID`, kết hợp timeout để xử lý các trường hợp chờ quá lâu. Project không triển khai deadlock detection phân tán vì đề tài tập trung vào Centralized 2PL.

\newpage

## Trang 6 - Tổng quan kiến trúc

Kiến trúc hệ thống gồm bốn lớp chính: dataset layer, storage layer, concurrency-control layer và presentation layer. Dataset layer bắt đầu từ `data/accounts.csv`, nơi chứa toàn bộ account gốc. Storage layer gồm 10 SQLite database trong thư mục `data/sites`. Mỗi database chỉ chứa account thuộc branch tương ứng.

Concurrency-control layer gồm `glm_server.py`, `lock_manager.py`, `glm_client.py` và `transaction.py`. `glm_server.py` chạy HTTP server. `lock_manager.py` chứa thuật toán cấp lock. `glm_client.py` là client dùng bởi transaction worker để gọi `/acquire`, `/release` và `/release_all`. `transaction.py` định nghĩa vòng đời transaction theo Strict 2PL: lập kế hoạch lock, acquire lock, execute, commit hoặc abort, sau đó release.

Simulation layer gồm `simulator.py` và `failure_demo.py`. `simulator.py` tạo workload benchmark với nhiều mức concurrency, ghi kết quả vào `output/results.csv` và log vào `output/simulation.log`. `failure_demo.py` tạo các tình huống lỗi như site down và lock timeout.

Presentation layer là `banking-dashboard`, một ứng dụng Next.js dùng để chạy simulation, xem KPI, biểu đồ, topology và logs trên web. Dashboard không thay đổi thuật toán cốt lõi mà đóng vai trò giao diện demo. Nhờ dashboard, người xem có thể quan sát trực quan GLM ở trung tâm, các branch site xung quanh, trạng thái offline và luồng log khi transaction chạy.

\newpage

## Trang 7 - Dataset và schema

Dataset chính của project là `data/accounts.csv`. File này chứa 1.000 account với ba cột: `AccountID`, `Balance` và `BranchID`. `AccountID` có dạng `A0001` đến `A1000`, giúp định danh tài khoản duy nhất. `Balance` là số dư dạng số nguyên, dùng để thực hiện transfer hoặc update. `BranchID` có dạng `B01` đến `B10`, cho biết account thuộc chi nhánh nào.

Việc dùng synthetic dataset giúp project tái lập được kết quả. Script `generate_dataset.py` có thể sinh lại dữ liệu theo seed cố định. Điều này quan trọng khi benchmark vì nếu dataset thay đổi ngẫu nhiên quá nhiều, mức contention và kết quả throughput/wait time cũng thay đổi khó giải thích.

Schema trong mỗi SQLite site được giữ đơn giản:

```sql
CREATE TABLE accounts (
    account_id TEXT PRIMARY KEY,
    balance INTEGER NOT NULL,
    branch_id TEXT NOT NULL
);
```

Thiết kế schema tối giản giúp tập trung vào concurrency control. Dữ liệu không cần nhiều bảng quan hệ vì mục tiêu không phải mô phỏng toàn bộ core banking, mà là quan sát lock conflict trên tài khoản. Account là đơn vị lock chính. Mỗi READ hoặc WRITE lock đều gắn với một `account_id`, và GLM duy trì queue riêng cho từng account.

\newpage

## Trang 8 - Phân mảnh ngang

Project áp dụng horizontal fragmentation theo `BranchID`. Nghĩa là các row có cùng branch được đưa vào cùng một SQLite database. Account thuộc B01 nằm trong `B01.db`, account thuộc B02 nằm trong `B02.db`, và tiếp tục như vậy đến B10. Đây là cách phân mảnh tự nhiên đối với bối cảnh ngân hàng, vì mỗi chi nhánh quản lý một tập tài khoản.

Script `fragment_dataset.py` đọc `accounts.csv`, nhóm dữ liệu theo `BranchID`, tạo database file tương ứng và insert account vào bảng `accounts`. Sau khi chạy script, thư mục `data/sites` chứa 10 database file độc lập. Điều này chứng minh dữ liệu đã được phân tán ở mức storage.

Phân mảnh ngang có hai lợi ích trong project. Thứ nhất, nó giúp transaction có thể là local hoặc cross-site. Nếu transaction phát sinh ở B01 và truy cập account thuộc B01, đó là local access. Nếu transaction phát sinh ở B01 nhưng truy cập account thuộc B08, đó là remote access. Thứ hai, phân mảnh tạo cơ sở cho failure scenario. Khi B03 bị đánh dấu offline, chỉ account thuộc B03 bị ảnh hưởng, còn các branch khác vẫn có thể hoạt động.

Trong project này, GLM không lưu dữ liệu account; nó chỉ quản lý lock theo account id. Việc route đến site nào là trách nhiệm của `SiteDatabaseManager`. Sự tách biệt này giúp kiến trúc rõ ràng: GLM quản lý concurrency, còn site database quản lý storage.

\newpage

## Trang 9 - Global Lock Manager

Global Lock Manager là thành phần trung tâm của project. Nó là nơi duy nhất có quyền cấp READ hoặc WRITE lock cho account. Trong thiết kế centralized 2PL, mỗi site hoặc worker không tự quyết định lock; tất cả phải gửi request đến lock manager trung tâm. Điều này giúp lock table có một nguồn sự thật duy nhất, tránh việc hai site cùng nghĩ rằng mình có quyền ghi vào cùng một account.

Trong code, GLM được triển khai ở `src/lock_manager.py` và được expose qua HTTP server trong `src/glm_server.py`. Server chạy ở `http://127.0.0.1:8765`. Các endpoint chính gồm `/health`, `/locks`, `/acquire`, `/release` và `/release_all`. Khi simulator chạy, nếu server chưa tồn tại, simulator có thể spawn server tự động; nếu server đã chạy, simulator dùng server hiện có.

Mỗi request acquire chứa `transaction_id`, `account_id`, `lock_type` và `timeout`. GLM kiểm tra trạng thái lock hiện tại của account, queue đang chờ và compatibility giữa lock mới với lock cũ. Nếu lock cấp được ngay, GLM trả về status granted và wait time gần như bằng 0. Nếu chưa cấp được, request được đưa vào queue và chờ đến khi lock tương thích hoặc hết timeout.

Việc tách GLM thành server riêng giúp project chứng minh rõ rằng concurrency control không nằm trong simulator thread. Đây là điểm quan trọng trong đề bài vì GLM phải là process riêng, đóng vai trò coordinator tập trung.

\newpage

## Trang 10 - READ lock và WRITE lock

READ lock là shared lock. Nhiều transaction có thể cùng giữ READ lock trên một account nếu không có WRITE lock đang hoạt động và không có WRITE request trước đó đang chờ theo fairness rule. READ lock phù hợp cho thao tác chỉ đọc, chẳng hạn kiểm tra số dư hoặc đọc account phục vụ điều kiện nghiệp vụ.

WRITE lock là exclusive lock. Khi một transaction giữ WRITE lock trên account, không transaction nào khác được đọc hoặc ghi account đó cho đến khi lock được release. Đây là điều kiện cần để ngăn lost update. Ví dụ, nếu hai transaction cùng muốn cập nhật `A0007`, chỉ một transaction được giữ WRITE lock, transaction còn lại phải chờ trong queue.

Trong project, transfer cần WRITE lock trên cả `from_account` và `to_account` vì số dư của cả hai account đều thay đổi. Update cần WRITE lock trên account được cập nhật. Nếu update có thêm check account, nó có thể cần READ lock để đọc dữ liệu kiểm tra. Cách lập lock plan này giúp mỗi transaction xin đúng loại lock cần thiết, không khóa quá rộng toàn bộ branch hay toàn bộ database.

Compatibility giữa READ và WRITE là trung tâm của thuật toán. READ tương thích với READ, nhưng không tương thích với WRITE. WRITE không tương thích với READ hoặc WRITE khác. GLM dùng nguyên tắc này để quyết định cấp lock hoặc đưa request vào trạng thái waiting.

\newpage

## Trang 11 - Strict Two-Phase Locking

Two-Phase Locking chia transaction thành hai pha. Pha thứ nhất là growing phase, trong đó transaction chỉ được acquire thêm lock và không release lock. Pha thứ hai là shrinking phase, trong đó transaction release lock và không acquire thêm lock mới. Nếu mọi transaction tuân thủ 2PL, lịch thực thi có thể được chứng minh là conflict-serializable.

Project sử dụng Strict 2PL, nghĩa là lock được giữ đến tận khi transaction commit hoặc abort. Strict 2PL chặt chẽ hơn basic 2PL vì nó không cho release WRITE lock sớm trước khi transaction kết thúc. Điều này giúp tránh dirty read: transaction khác không thể đọc dữ liệu do một transaction chưa commit ghi ra.

Trong `transaction.py`, vòng đời transaction có dạng: lập lock plan, acquire tất cả lock cần thiết, thực hiện đọc/ghi dữ liệu, ghi log COMMIT nếu thành công hoặc ABORT nếu lỗi, cuối cùng gọi release all trong khối cleanup. Dù transaction thành công hay thất bại, hệ thống đều cố gắng release lock để không làm kẹt queue.

Strict 2PL tạo ra trade-off. Nó làm correctness dễ chứng minh hơn nhưng có thể tăng wait time vì lock được giữ lâu hơn. Đây chính là lý do benchmark của project đo AverageWaitTime và MaxWaitTime. Khi concurrency cao, nhiều transaction phải chờ lock được release sau commit/abort, từ đó thể hiện bottleneck tại GLM.

\newpage

## Trang 12 - Lock ordering và deadlock prevention

Transfer transaction thường cần hai WRITE lock. Nếu transaction T1 khóa A rồi chờ B, trong khi T2 khóa B rồi chờ A, deadlock có thể xảy ra. Để tránh trường hợp này, project áp dụng deterministic lock ordering: tất cả account id cần lock được sắp xếp tăng dần trước khi acquire. Nhờ đó, mọi transaction đều xin lock theo cùng một thứ tự toàn cục.

Ví dụ, một transfer từ `A0090` sang `A0003` vẫn sẽ xin lock `A0003` trước rồi mới đến `A0090`, vì `A0003` nhỏ hơn. Nếu transaction khác cũng cần hai account này, nó cũng phải xin theo cùng thứ tự. Điều này loại bỏ circular wait, một trong bốn điều kiện cần để deadlock xảy ra.

Lock ordering là giải pháp đơn giản và phù hợp với project học thuật. Thay vì triển khai distributed deadlock detection hoặc wait-for graph, hệ thống ngăn deadlock từ đầu bằng quy tắc acquire lock nhất quán. Tuy nhiên, timeout vẫn được giữ như một cơ chế bảo vệ bổ sung. Nếu vì lý do nào đó request chờ quá lâu, GLM có thể trả timeout và transaction abort.

Khi demo, phần lock timeout không nhằm chứng minh deadlock detection mà chứng minh hệ thống không chờ vô hạn dưới contention. Đây là một điểm quan trọng đối với hệ thống phân tán: dù correctness quan trọng, hệ thống cũng cần cơ chế thoát khỏi trạng thái chờ kéo dài.

\newpage

## Trang 13 - Transaction model

Project định nghĩa hai loại transaction chính. Loại thứ nhất là transfer, đại diện cho giao dịch chuyển tiền từ một account sang account khác. Transfer cần kiểm tra số dư nguồn, trừ tiền ở account nguồn và cộng tiền vào account đích. Vì cả hai số dư thay đổi, transaction cần WRITE lock trên cả hai account.

Loại thứ hai là update, đại diện cho thao tác cập nhật số dư một account. Update có thể cộng hoặc trừ một lượng tiền nhất định. Trong demo failure, update được dùng để gửi giao dịch vào account `A0019`, account thuộc B03. Khi B03 offline, update sẽ xin lock thành công nhưng abort khi truy cập site down.

Mỗi transaction có `transaction_id` để log và để GLM theo dõi lock owner. Transaction cũng có `origin_branch`, thể hiện chi nhánh phát sinh request. Origin branch giúp phân biệt local access và remote access, đồng thời làm log dễ đọc hơn trong demo.

Mô hình transaction được giữ vừa đủ để quan sát conflict. Nếu transaction quá phức tạp, demo sẽ khó giải thích. Nếu transaction quá đơn giản, bottleneck tại GLM không rõ. Transfer và update là lựa chọn cân bằng: có thể tạo xung đột WRITE lock trên hot accounts, có thể tạo cross-site transaction, và có thể dùng để kiểm tra failure.

\newpage

## Trang 14 - SiteDatabaseManager

`SiteDatabaseManager` chịu trách nhiệm route thao tác đọc/ghi đến đúng SQLite site. Nó dùng mapping từ `AccountID` sang `BranchID` để biết account nằm ở database nào. Khi transaction muốn đọc hoặc cập nhật account, manager tìm branch tương ứng rồi mở kết nối đến file SQLite của branch đó.

Manager cũng quản lý trạng thái up/down của site thông qua `data/site_status.json`. Nếu branch đang down, thao tác truy cập vào branch đó sẽ raise lỗi site unavailable. Đây là cơ sở cho failure demo. Khi B03 bị click offline trên dashboard, status được ghi vào file và backend sẽ xem B03 là unavailable.

Một vai trò khác của manager là mô phỏng network latency. Nếu transaction phát sinh từ cùng branch với account, độ trễ được xem là local và nhỏ hơn. Nếu transaction truy cập account ở branch khác, độ trễ remote lớn hơn. Mô phỏng này làm cho cross-site transaction có chi phí rõ hơn, dù tất cả database đang nằm trên cùng máy.

Điểm thiết kế quan trọng là site manager không cấp lock. Nó giả định transaction đã xin lock từ GLM trước khi gọi vào storage. Nhờ phân tách này, project tránh lẫn lộn giữa storage-level locking của SQLite và distributed concurrency control của Centralized 2PL.

\newpage

## Trang 15 - GLM HTTP API

GLM server cung cấp một API đơn giản để các transaction worker tương tác. Endpoint `/health` dùng để kiểm tra server đang chạy và lấy thông tin process id. Endpoint `/locks` dùng để xem trạng thái lock hiện tại, hữu ích cho debug và dashboard. Endpoint `/acquire` là endpoint quan trọng nhất, nhận yêu cầu xin lock từ transaction.

Một request `/acquire` có dạng:

```json
{
  "transaction_id": "TX-100-001",
  "account_id": "A0007",
  "lock_type": "WRITE",
  "timeout": 3.0
}
```

Nếu GLM cấp lock, response có status `granted` và trường `wait_time`. Nếu request timeout, GLM trả HTTP status tương ứng và client chuyển thành `LockTimeoutError`. Endpoint `/release` release một lock cụ thể, còn `/release_all` release toàn bộ lock của transaction.

API này tuy nhỏ nhưng thể hiện đúng ý tưởng phân tán: transaction worker không gọi trực tiếp object lock manager trong cùng process, mà giao tiếp qua network-like boundary. Điều này làm project gần với mô hình distributed system hơn, nơi site phải gửi message đến lock coordinator.

\newpage

## Trang 16 - Simulator và workload

`simulator.py` tạo workload benchmark cho hệ thống. Nó có thể chạy full benchmark với ba mức concurrency 10, 50 và 100, hoặc chạy từng mức riêng qua tham số `--concurrency`. Khi dashboard bấm nút C=10, C=50 hoặc C=100, API Next.js gọi simulator với đúng concurrency đó.

Workload gồm nhiều transaction chạy đồng thời bằng Python threads. Mỗi transaction được gán origin branch ngẫu nhiên. Loại transaction có thể là transfer hoặc update, với tỷ lệ transfer cao hơn để tạo nhiều thao tác ghi hai account. Project cũng dùng hot accounts để tăng contention. Hot accounts là nhóm tài khoản thường được chọn với xác suất cao, mô phỏng các tài khoản có tần suất giao dịch lớn.

Khi concurrency thấp, ít transaction tranh chấp cùng account nên wait time thấp. Khi concurrency tăng, nhiều transaction cùng xin WRITE lock trên hot account, queue tại GLM dài hơn. Đây là cơ chế tạo bottleneck effect trong benchmark.

Simulator ghi hai loại output quan trọng. File `output/results.csv` chứa metrics tổng hợp theo concurrency. File `output/simulation.log` chứa log chi tiết từng transaction và từng lock request. Hai file này được dùng bởi `analysis.py` để vẽ chart và bởi dashboard để hiển thị dữ liệu thời gian gần thực.

\newpage

## Trang 17 - Metrics đánh giá

Các metrics chính của project gồm `AverageWaitTime`, `MaxWaitTime`, `AverageQueueWait`, `Throughput`, `Success`, `Failed`, `AbortRate`, `InitialTotalBalance`, `FinalTotalBalance` và `CrossSiteTransactions`. Mỗi metric phục vụ một câu hỏi đánh giá khác nhau.

`AverageWaitTime` đo thời gian chờ lock trung bình của transaction. Đây là chỉ số quan trọng nhất để chứng minh bottleneck. `MaxWaitTime` cho biết trường hợp tệ nhất trong một scenario. Nếu max wait quá cao, điều đó cho thấy có transaction bị kẹt lâu do contention.

`Throughput` đo số transaction commit thành công trên mỗi giây. Khi concurrency tăng, throughput không nhất thiết tăng. Nếu GLM trở thành điểm nghẽn, throughput có thể giảm hoặc đi ngang dù số thread nhiều hơn. Đây là hiện tượng cần phân tích trong report.

`Success`, `Failed` và `AbortRate` giúp kiểm tra mức độ ổn định. Trong benchmark bình thường, abort rate thường thấp hoặc bằng 0 nếu timeout đủ rộng. Trong failure demo, abort là kết quả mong muốn để chứng minh hệ thống xử lý lỗi.

`CrossSiteTransactions` đo số transaction chạm nhiều branch. Chỉ số này giúp chứng minh workload thật sự có yếu tố phân tán, không chỉ xử lý local transaction trong một site duy nhất.

\newpage

## Trang 18 - Logging strategy

Log là deliverable quan trọng vì nó chứng minh transaction thật sự xin lock từ GLM và đo được wait time. File `output/simulation.log` ghi các event như `BEGIN`, `REQUEST`, `WAITING`, `GRANTED`, `COMMIT`, `ABORT`, `RELEASE`, `TIMEOUT` và `SCENARIO`.

Dòng `REQUEST` cho biết transaction xin lock loại gì trên account nào, đồng thời ghi queue position nếu có. Dòng `WAITING` cho biết transaction chưa được cấp lock và lý do chờ, ví dụ đang có writer khác. Dòng `GRANTED` ghi wait time cho lock request đó. Dòng `COMMIT` hoặc `ABORT` ghi `wait_total`, tức tổng thời gian transaction đã chờ lock trong toàn bộ vòng đời.

Ví dụ log:

```text
TX-100-001 REQUEST WRITE A0007 queue_position=1
TX-100-001 GRANTED WRITE A0007 wait=0.0005s
TX-100-001 COMMIT wait_total=0.8581s run_time=...
TX-100-001 RELEASE WRITE A0007
```

Log giúp kiểm chứng bằng mắt thường. Khi quay video, người xem có thể thấy các dòng WAITING và GRANTED xuất hiện sau khi chạy benchmark. Khi demo failure, log thể hiện rõ ABORT và RELEASE. Điều này làm cho project minh bạch hơn so với chỉ trình bày số liệu cuối cùng.

\newpage

## Trang 19 - Phân tích bottleneck

Centralized 2PL có ưu điểm là đơn giản: mọi lock request tập trung tại một nơi. Tuy nhiên, chính sự tập trung này tạo ra bottleneck. Khi concurrency thấp, GLM xử lý request nhanh và queue ngắn. Khi concurrency tăng, đặc biệt với hot accounts, nhiều transaction cùng xin WRITE lock trên cùng account. Vì WRITE lock là exclusive, GLM phải serialize các request xung đột.

Trong benchmark, bottleneck được quan sát thông qua hai xu hướng. Thứ nhất, AverageWaitTime tăng khi concurrency tăng từ 10 lên 50 và 100. Thứ hai, Throughput không tăng tương ứng với số thread; nó có thể giảm vì nhiều thread dành thời gian chờ lock thay vì commit.

Hiện tượng này phù hợp với lý thuyết trong hệ thống phân tán. Tăng offered load không đảm bảo tăng completed load nếu có một tài nguyên dùng chung bị tranh chấp. GLM chính là tài nguyên dùng chung đó. Nó không chỉ xử lý message mà còn áp dụng compatibility rule, quản lý queue và đảm bảo fairness.

Project không cố chứng minh GLM là lựa chọn tệ, mà chứng minh trade-off của nó. Với workload ít contention, Centralized 2PL có thể hoạt động tốt và dễ quản lý. Với workload nhiều contention, bottleneck trở nên rõ. Đây là kết luận quan trọng cần đưa vào báo cáo và video demo.

\newpage

## Trang 20 - Failure scenario: Site down

Failure scenario đầu tiên mô phỏng câu hỏi: điều gì xảy ra khi một node bị kill. Trong project, node được chọn là B03. Khi người dùng click B03 trên dashboard, trạng thái B03 chuyển sang offline và được lưu trong `data/site_status.json`. Các branch khác vẫn online.

Sau đó, demo gửi một update transaction vào account `A0019`. Account này thuộc B03 trong dataset mặc định. Transaction vẫn phải xin WRITE lock từ GLM trước, vì Strict 2PL không bị bỏ qua ngay cả khi site có thể down. Khi lock được cấp, transaction mới gọi site manager để cập nhật account. Lúc này site manager phát hiện B03 đang offline và raise lỗi `SITE_DOWN B03`.

Kết quả đúng là transaction abort. Sau abort, GLM release toàn bộ lock đã cấp cho transaction. Đây là điểm cần nhấn mạnh: failure không được làm lock bị giữ mãi. Nếu lock không release, các transaction khác có thể chờ vô hạn và hệ thống bị kẹt.

Log kỳ vọng gồm các dòng `SITE_DOWN B03`, `REQUEST WRITE A0019`, `GRANTED WRITE A0019`, `ABORT reason=SITE_DOWN B03` và `RELEASE`. Demo này chứng minh hệ thống xử lý site failure theo cách an toàn: không commit dữ liệu lỗi và không treo lock.

\newpage

## Trang 21 - Failure scenario: Lock timeout

Failure scenario thứ hai là lock timeout. Trong tình huống này, một transaction giữ WRITE lock trên account hot trong một khoảng thời gian. Transaction thứ hai cũng xin WRITE lock trên cùng account, nhưng vì WRITE lock đang bị giữ nên nó phải chờ. Nếu thời gian chờ vượt quá `lock_timeout`, GLM trả timeout và transaction thứ hai abort.

Mục tiêu của timeout không phải làm tăng throughput, mà bảo vệ hệ thống khỏi trạng thái chờ vô hạn. Trong distributed systems, một transaction có thể chờ quá lâu do node chậm, request bị nghẽn hoặc transaction khác giữ tài nguyên lâu bất thường. Timeout cho phép hệ thống kết thúc transaction đang chờ và giải phóng tài nguyên liên quan.

Trong demo, log kỳ vọng gồm `HOLDING WRITE A0001`, `WAITING WRITE A0001`, `TIMEOUT WRITE A0001`, `ABORT` và `RELEASE`. Khi dashboard đọc log, topology có thể hiển thị GLM nhấp nháy đỏ hoặc particle lỗi để biểu diễn timeout.

Lock timeout cũng giúp giải thích trade-off của Strict 2PL. Vì lock được giữ đến commit/abort, transaction khác có thể phải chờ lâu. Timeout là cơ chế an toàn để giới hạn thời gian chờ, nhưng nếu timeout quá ngắn, hệ thống có thể abort nhiều transaction không cần thiết. Vì vậy timeout cần được cấu hình cẩn thận.

\newpage

## Trang 22 - Web dashboard

`banking-dashboard` là giao diện web dùng để demo project trực quan. Dashboard được xây dựng bằng Next.js, React, Recharts, Framer Motion và lucide-react. Giao diện có bốn trang chính: Dashboard, Topology, Logs và Control.

Trang Dashboard hiển thị KPI, chart throughput, chart wait time, topology thu nhỏ, control panel và live log stream. Đây là trang tổng hợp để người xem hiểu toàn cảnh hệ thống. Trang Topology hiển thị GLM ở giữa và 10 branch xung quanh. Người dùng có thể click branch để chuyển trạng thái offline/online. Trang Logs hiển thị log toàn màn hình với các event như REQUEST, WAITING, GRANTED, ABORT. Trang Control cho phép chạy benchmark C=10, C=50, C=100, chạy custom transaction và demo lock timeout.

Dashboard không thay thế backend. Khi người dùng bấm nút benchmark, dashboard gọi API route `/api/run-simulation`, route này chạy Python simulator trong repo backend. Khi người dùng click branch, dashboard gọi `/api/fault` để cập nhật `site_status.json`. Khi đọc log, dashboard gọi `/api/logs` để lấy nội dung file output.

Nhờ dashboard, video demo không cần tập trung vào terminal. Người xem có thể thấy luồng xử lý, kết quả và failure bằng giao diện trực quan. Điều này giúp project dễ trình bày trong 3-5 phút.

\newpage

## Trang 23 - Kế hoạch demo video

Video demo nên dài 3-5 phút và thực hiện chủ yếu trên web dashboard. Trước khi quay, cần chạy `npm run dev` trong thư mục `banking-dashboard`, bảo đảm dữ liệu đã được generate và fragment. Trình duyệt nên mở `http://localhost:3000`, zoom 100-110%, và tất cả branch nên ở trạng thái online.

Phần đầu video giới thiệu project trên Dashboard: 1.000 accounts, 10 branch sites, GLM server và Centralized 2PL. Phần tiếp theo chuyển sang Topology để chỉ GLM ở giữa và các branch xung quanh. Sau đó vào Control để chạy lần lượt C=10, C=50 và C=100. Khi mỗi scenario hoàn thành, nói ngắn gọn về throughput và wait time.

Sau benchmark, quay lại Dashboard để chỉ chart. Wait Time Chart nên tăng khi concurrency tăng, Throughput Chart có xu hướng giảm hoặc không tăng tương ứng. Tiếp theo mở Logs để chỉ các dòng REQUEST, WAITING, GRANTED, COMMIT và `wait_total`.

Phần failure bắt buộc là click B03 offline, gửi custom update vào `A0019`, sau đó xem log ABORT và RELEASE. Cuối cùng chạy Demo Lock Timeout và chỉ log TIMEOUT. Kết luận cần nêu trade-off: Centralized 2PL đảm bảo correctness nhưng GLM là bottleneck và single point of failure.

\newpage

## Trang 24 - Công nghệ sử dụng

Backend dùng Python 3 vì ngôn ngữ này có thư viện chuẩn mạnh cho file, CSV, SQLite, threading và HTTP server. `sqlite3` được dùng để tạo database site riêng cho từng branch. `threading` hoặc `ThreadPoolExecutor` được dùng để mô phỏng concurrent transactions. `http.server` hoặc lớp server tương ứng được dùng để expose GLM API trên localhost.

`matplotlib` được dùng để vẽ chart từ `results.csv`, bao gồm wait time chart, throughput chart, throughput-latency chart và abort rate chart. Các chart này là bằng chứng trực quan cho phần analysis report.

Frontend dùng Next.js và React. Next.js API routes đóng vai trò cầu nối giữa web dashboard và Python backend. Recharts được dùng để hiển thị biểu đồ trong dashboard. Framer Motion giúp topology và các trạng thái chạy simulation có animation mượt. Lucide-react cung cấp icon cho sidebar, button và KPI.

Việc kết hợp Python backend và Next.js dashboard giúp project có hai lớp rõ ràng: thuật toán và mô phỏng nằm ở Python, còn trình bày và demo nằm ở web. Đây là lựa chọn phù hợp vì đề tài chính là distributed database, không phải frontend; dashboard chỉ làm cho kết quả dễ hiểu hơn.

\newpage

## Trang 25 - Cấu trúc thư mục

Thư mục `data` chứa dataset và các database site. `accounts.csv` là dataset gốc. `site_status.json` lưu trạng thái online/offline của B01 đến B10. Thư mục `data/sites` chứa `B01.db` đến `B10.db`.

Thư mục `src` chứa code backend. `generate_dataset.py` sinh dataset. `fragment_dataset.py` phân mảnh dataset. `site_database.py` route thao tác đến site database. `lock_manager.py` chứa thuật toán GLM. `glm_server.py` chạy GLM HTTP server. `glm_client.py` là client gọi GLM. `transaction.py` định nghĩa logic transaction theo Strict 2PL. `simulator.py` chạy benchmark. `analysis.py` vẽ chart. `failure_demo.py` chạy failure scenarios. `self_check.py` kiểm tra tích hợp.

Thư mục `output` chứa kết quả chạy: `simulation.log`, `results.csv`, `failure_demo.log` và các chart PNG. Thư mục `docs` chứa proposal, design document, analysis report, demo script và file proposal mở rộng này.

Ở cấp workspace, `banking-dashboard` là frontend riêng. Dù nằm cùng workspace, dashboard gọi sang backend thông qua đường dẫn tương đối `../distributed-c2pl-banking`. Điều này cho phép demo web chạy trực tiếp trên dữ liệu và script thật của project.

\newpage

## Trang 26 - Quy trình chạy hệ thống

Quy trình chuẩn bắt đầu bằng việc cài dependency Python:

```powershell
cd "D:\STUDY\CSDL PHÂN TÁN\finalProject\distributed-c2pl-banking"
pip install -r requirements.txt
```

Sau đó sinh dataset và phân mảnh:

```powershell
python src/generate_dataset.py
python src/fragment_dataset.py
```

Để chạy benchmark bằng CLI:

```powershell
python src/simulator.py
python src/analysis.py
```

Để chạy demo failure:

```powershell
python src/failure_demo.py
```

Để chạy web dashboard:

```powershell
cd "D:\STUDY\CSDL PHÂN TÁN\finalProject\banking-dashboard"
npm run dev
```

Sau đó mở `http://localhost:3000`. Nếu bấm benchmark trên dashboard, Next.js sẽ gọi Python simulator tự động. Nếu GLM server chưa chạy, simulator có thể tự spawn GLM. Nếu GLM đã chạy, simulator sẽ dùng server hiện có.

Quy trình này được thiết kế để đơn giản khi demo. Người quay video chỉ cần chuẩn bị dữ liệu trước, chạy dashboard, rồi thao tác trên web.

\newpage

## Trang 27 - Kế hoạch kiểm thử

Kiểm thử project gồm bốn nhóm. Nhóm thứ nhất là kiểm thử dataset. Cần kiểm tra `accounts.csv` có đủ 1.000 dòng dữ liệu, account id không trùng, branch id nằm trong B01-B10 và balance là số nguyên hợp lệ. Sau khi fragment, mỗi account phải xuất hiện đúng một lần trong site database tương ứng.

Nhóm thứ hai là kiểm thử GLM. Cần kiểm tra `/health` trả về status ok. Cần kiểm tra READ lock tương thích với READ lock, WRITE lock không tương thích với READ hoặc WRITE đang hoạt động, timeout hoạt động khi request chờ quá lâu, và release_all giải phóng toàn bộ lock của transaction.

Nhóm thứ ba là kiểm thử transaction. Transfer phải acquire lock trước khi ghi, commit khi đủ điều kiện và release lock sau khi kết thúc. Nếu lỗi xảy ra, transaction phải abort và release lock. Update cũng cần tuân thủ cùng vòng đời.

Nhóm thứ tư là kiểm thử tích hợp. Chạy `self_check.py`, chạy benchmark C=10/50/100, kiểm tra `results.csv`, xem log có REQUEST/WAITING/GRANTED/RELEASE, chạy failure demo site down và timeout. Nếu dashboard được dùng, cần kiểm tra nút benchmark, topology offline/online, log refresh và custom transaction.

\newpage

## Trang 28 - Rủi ro và cách giảm thiểu

Rủi ro đầu tiên là GLM server không chạy hoặc port 8765 bị chiếm. Cách giảm thiểu là dùng `/health` để kiểm tra, hoặc để simulator tự spawn GLM khi cần. Nếu port bị chiếm bởi process cũ, có thể dừng process hoặc đổi cấu hình.

Rủi ro thứ hai là dataset chưa được generate hoặc chưa được fragment. Khi đó dashboard có thể không tìm thấy account hoặc site database. Cách giảm thiểu là chạy `generate_dataset.py` và `fragment_dataset.py` trước khi demo, sau đó kiểm tra thư mục `data/sites`.

Rủi ro thứ ba là kết quả benchmark thay đổi theo máy. Throughput và wait time phụ thuộc CPU, Python version và tải hệ thống. Vì vậy report nên nhấn mạnh xu hướng thay vì cam kết con số tuyệt đối. Điều cần chứng minh là wait time tăng và throughput không scale tuyến tính khi concurrency tăng.

Rủi ro thứ tư là custom transaction không abort khi demo B03 vì account nhập không thuộc B03. Cách giảm thiểu là dùng account đã kiểm tra: `A0019` thuộc B03 trong dataset mặc định. Rủi ro thứ năm là log quá dài khó tìm. Cách giảm thiểu là dùng trang Logs, refresh sau mỗi demo và tìm các keyword như `SITE_DOWN`, `ABORT`, `TIMEOUT`, `wait_total`.

\newpage

## Trang 29 - Kết quả mong đợi

Kết quả mong đợi của project là một hệ thống mô phỏng chạy được end-to-end. Người dùng có thể sinh dataset, phân mảnh database, chạy GLM server, chạy transaction benchmark, xem kết quả và demo lỗi. Tất cả thành phần chính phải có log hoặc output để kiểm chứng.

Với benchmark, kết quả mong đợi là C=10 có wait time thấp. Khi tăng lên C=50 và C=100, wait time tăng vì queue tại GLM dài hơn. Throughput có thể giảm hoặc đi ngang khi concurrency tăng, thể hiện bottleneck. Abort rate trong benchmark bình thường nên thấp, vì timeout không nên quá aggressive trong workload thường.

Với failure site down, kết quả mong đợi là transaction vào account thuộc B03 abort và release lock. Với lock timeout, transaction chờ quá lâu abort và log TIMEOUT xuất hiện. Hai kết quả này chứng minh hệ thống không chỉ chạy trong điều kiện bình thường mà còn có phản ứng khi lỗi xảy ra.

Với dashboard, kết quả mong đợi là người xem có thể hiểu project trong vài phút: thấy GLM ở trung tâm, thấy branch site, chạy benchmark bằng nút, xem chart, xem log và kích hoạt failure. Dashboard biến phần kỹ thuật vốn khó quan sát thành một demo trực quan.

\newpage

## Trang 30 - Liên hệ lý thuyết Özsu & Valduriez

Theo lý thuyết hệ cơ sở dữ liệu phân tán, concurrency control cần bảo đảm rằng các transaction đồng thời tạo ra lịch tương đương với một lịch tuần tự hợp lệ. Two-Phase Locking là một kỹ thuật cổ điển để bảo đảm conflict serializability. Trong môi trường phân tán, lock manager có thể được tổ chức theo nhiều cách: centralized, primary-copy hoặc distributed. Project chọn centralized 2PL để tập trung vào mô hình có một coordinator duy nhất.

Centralized 2PL có ưu điểm là lock table nằm tại một nơi. Điều này làm quyết định cấp lock rõ ràng và tránh việc các site phải đồng bộ trạng thái lock với nhau. Nó cũng làm demo dễ hiểu: mọi request đi đến GLM và mọi queue nằm ở GLM. Tuy nhiên, lý thuyết cũng chỉ ra hạn chế: coordinator trung tâm có thể trở thành bottleneck và single point of failure.

Project chứng minh đúng trade-off này. Khi concurrency thấp, GLM hoạt động hiệu quả. Khi concurrency tăng, hot account làm GLM phải serialize nhiều WRITE lock, wait time tăng và throughput giảm. Failure demo cũng cho thấy nếu site down hoặc lock không được cấp kịp, transaction phải abort để bảo vệ correctness.

Do đó, project không chỉ triển khai một thuật toán mà còn minh họa trực tiếp nội dung lý thuyết: dữ liệu phân tán, khóa tập trung, correctness cao, nhưng scalability bị giới hạn bởi coordinator.

\newpage

## Trang 31 - Đóng góp của project

Đóng góp thứ nhất là mô hình hóa distributed banking bằng nhiều SQLite sites. Dù chạy trên localhost, việc tách dữ liệu thành 10 database file và route theo branch giúp thể hiện rõ khái niệm horizontal fragmentation.

Đóng góp thứ hai là triển khai GLM như server/process riêng, không chỉ là object nằm trong simulator. Điều này làm cơ chế centralized lock coordination gần với distributed system hơn. Transaction phải gọi HTTP API để xin lock, và GLM giữ lock table trung tâm.

Đóng góp thứ ba là logging chi tiết. Project không chỉ trả ra kết quả cuối mà ghi từng bước REQUEST, WAITING, GRANTED, COMMIT, ABORT và RELEASE. Nhờ đó có thể đo wait time per transaction và giải thích queue behavior.

Đóng góp thứ tư là benchmark rõ ràng với C=10, C=50 và C=100. Các chỉ số được lưu vào CSV và vẽ chart. Điều này giúp phân tích bottleneck có bằng chứng định lượng.

Đóng góp thứ năm là dashboard demo. Dashboard giúp project dễ trình bày trong lớp học, vì người xem không cần đọc toàn bộ terminal output mà vẫn thấy topology, KPI, chart, log và failure. Đây là lớp trình bày làm tăng tính thuyết phục của project.

\newpage

## Trang 32 - Kết luận và hướng phát triển

Project đề xuất và triển khai một mô phỏng Centralized 2PL cho hệ thống ngân hàng số phân tán. Dữ liệu được phân mảnh ngang thành 10 SQLite sites, transaction chạy đồng thời, và mọi READ/WRITE lock đều được cấp bởi Global Lock Manager trung tâm. Thiết kế này giúp chứng minh rõ cơ chế Strict 2PL, lock queue, wait time và bottleneck effect.

Kết quả mong đợi cho thấy khi concurrency tăng từ 10 lên 100, wait time tăng do nhiều transaction tranh chấp hot accounts. Throughput không scale tuyến tính vì GLM phải serialize các WRITE lock xung đột. Failure demo cho thấy khi B03 down hoặc lock timeout xảy ra, transaction abort và release lock đúng cách. Đây là bằng chứng rằng hệ thống ưu tiên correctness và không để lock bị giữ vô hạn.

Trong tương lai, project có thể mở rộng theo nhiều hướng. Thứ nhất, triển khai distributed 2PL để so sánh với centralized 2PL. Thứ hai, thêm replicated data và quorum protocol. Thứ ba, bổ sung deadlock detection bằng wait-for graph. Thứ tư, chạy các site trên nhiều máy hoặc container để mô phỏng network thật hơn. Thứ năm, mở rộng dashboard để hiển thị lock table real-time và lịch sử transaction chi tiết.

Tóm lại, Centralized 2PL là một lựa chọn phù hợp để học và chứng minh distributed concurrency control: dễ hiểu, dễ kiểm chứng correctness, nhưng thể hiện rất rõ giới hạn về bottleneck và single point of failure.

